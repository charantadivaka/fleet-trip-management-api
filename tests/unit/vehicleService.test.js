import { jest, describe, it, expect, beforeEach } from '@jest/globals';

const mockQuery = jest.fn();
const mockExecute = jest.fn();
const mockBeginTransaction = jest.fn();
const mockCommit = jest.fn();
const mockRollback = jest.fn();
const mockRelease = jest.fn();

const mockConnection = {
  execute: mockExecute,
  beginTransaction: mockBeginTransaction,
  commit: mockCommit,
  rollback: mockRollback,
  release: mockRelease,
};

const mockGetConnection = jest.fn().mockResolvedValue(mockConnection);

const mockExecuteQuery = jest.fn((sql, params = [], connection = null) => {
  if (connection) {
    return connection.execute(sql, params);
  }
  return mockQuery(sql, params);
});

const mockWithTransaction = jest.fn(async (fn) => {
  const connection = await mockGetConnection();
  try {
    await connection.beginTransaction();
    const result = await fn(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
});

jest.unstable_mockModule('../../src/config/db.js', () => ({
  query: mockQuery,
  getConnection: mockGetConnection,
  executeQuery: mockExecuteQuery,
  withTransaction: mockWithTransaction,
  pool: {},
}));

const { VehicleService } = await import('../../src/services/vehicleService.js');
const { ConflictError, NotFoundError } = await import('../../src/utils/errors.js');

describe('VehicleService — Unit Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createVehicle', () => {
    it('should create vehicle with currentDriverId atomically and unassign driver previous vehicle', async () => {
      // 1. Plate check -> available
      mockExecute.mockResolvedValueOnce([[]]);
      // 2. Driver lock -> ACTIVE
      mockExecute.mockResolvedValueOnce([[{ id: 'drv-001', name: 'Alex Johnson', status: 'ACTIVE' }]]);
      // 3. Previous vehicle held by driver -> veh-old
      mockExecute.mockResolvedValueOnce([[{ id: 'veh-old' }]]);
      // 4. Active trip check on veh-old -> none
      mockExecute.mockResolvedValueOnce([[]]);
      // 5. Unassign veh-old
      mockExecute.mockResolvedValueOnce([{ affectedRows: 1 }]);
      // 6. Insert new vehicle
      mockExecute.mockResolvedValueOnce([{ affectedRows: 1 }]);

      // 7. Return created vehicle via getVehicleById
      mockQuery.mockResolvedValueOnce([
        [
          {
            id: 'veh-new',
            plateNumber: '8ABC999',
            model: 'Model Y',
            make: 'Tesla',
            year: 2025,
            status: 'ASSIGNED',
            driverId: 'drv-001',
            driverName: 'Alex Johnson',
            driverEmail: 'alex@fleet.com',
            driverPhone: '555-0101',
          },
        ],
      ]);

      const result = await VehicleService.createVehicle({
        plateNumber: '8ABC999',
        model: 'Model Y',
        make: 'Tesla',
        year: 2025,
        currentDriverId: 'drv-001',
      });

      expect(mockBeginTransaction).toHaveBeenCalled();
      expect(mockCommit).toHaveBeenCalled();
      expect(mockRelease).toHaveBeenCalled();
      expect(result.status).toBe('ASSIGNED');
      expect(result.currentDriver.id).toBe('drv-001');
    });

    it('should roll back createVehicle if driver previous vehicle has an active trip', async () => {
      mockExecute.mockResolvedValueOnce([[]]);
      mockExecute.mockResolvedValueOnce([[{ id: 'drv-001', name: 'Alex Johnson', status: 'ACTIVE' }]]);
      mockExecute.mockResolvedValueOnce([[{ id: 'veh-old' }]]);
      mockExecute.mockResolvedValueOnce([[{ id: 'trp-active-1' }]]);

      await expect(
        VehicleService.createVehicle({
          plateNumber: '8ABC999',
          model: 'Model Y',
          make: 'Tesla',
          year: 2025,
          currentDriverId: 'drv-001',
        })
      ).rejects.toThrow(ConflictError);

      expect(mockRollback).toHaveBeenCalled();
      expect(mockRelease).toHaveBeenCalled();
      expect(mockCommit).not.toHaveBeenCalled();
    });
  });

  describe('assignVehicle', () => {
    it('should successfully assign vehicle to active driver inside a transaction', async () => {
      // 1. Target vehicle lock -> AVAILABLE
      mockExecute.mockResolvedValueOnce([[{ id: 'veh-001', status: 'AVAILABLE', currentDriverId: null }]]);
      // 2. Driver lock -> ACTIVE
      mockExecute.mockResolvedValueOnce([[{ id: 'drv-001', name: 'Alex Johnson', status: 'ACTIVE' }]]);
      // 3. Driver previous vehicles -> none
      mockExecute.mockResolvedValueOnce([[]]);
      // 4. Update target vehicle assignment
      mockExecute.mockResolvedValueOnce([{ affectedRows: 1 }]);

      // 5. Return updated vehicle via getVehicleById
      mockQuery.mockResolvedValueOnce([
        [
          {
            id: 'veh-001',
            plateNumber: '7XYZ101',
            model: 'Model 3',
            make: 'Tesla',
            status: 'ASSIGNED',
            driverId: 'drv-001',
            driverName: 'Alex Johnson',
            driverEmail: 'alex@fleet.com',
            driverPhone: '555-0101',
          },
        ],
      ]);

      const result = await VehicleService.assignVehicle('veh-001', 'drv-001');

      expect(mockBeginTransaction).toHaveBeenCalled();
      expect(mockCommit).toHaveBeenCalled();
      expect(mockRelease).toHaveBeenCalled();
      expect(mockExecute.mock.calls[0][0]).toMatch(/FROM vehicles WHERE id = \? FOR UPDATE/i);
      expect(mockExecute.mock.calls[1][0]).toMatch(/FROM drivers WHERE id = \? FOR UPDATE/i);
      expect(result.status).toBe('ASSIGNED');
      expect(result.currentDriver.id).toBe('drv-001');
    });

    it('should throw ConflictError and roll back if vehicle is under MAINTENANCE', async () => {
      mockExecute.mockResolvedValueOnce([[{ id: 'veh-006', status: 'MAINTENANCE', currentDriverId: null }]]);

      await expect(
        VehicleService.assignVehicle('veh-006', 'drv-001')
      ).rejects.toThrow(ConflictError);

      expect(mockRollback).toHaveBeenCalled();
      expect(mockRelease).toHaveBeenCalled();
      expect(mockCommit).not.toHaveBeenCalled();
    });

    it('should throw ConflictError if target vehicle has an active trip with another driver', async () => {
      mockExecute.mockResolvedValueOnce([[{ id: 'veh-001', status: 'ASSIGNED', currentDriverId: 'drv-other' }]]);
      mockExecute.mockResolvedValueOnce([[{ id: 'trp-active-1' }]]);

      await expect(
        VehicleService.assignVehicle('veh-001', 'drv-001')
      ).rejects.toThrow(ConflictError);

      expect(mockExecute.mock.calls[1][0]).toMatch(/FROM trips WHERE vehicle_id = \? AND status = 'ACTIVE'/i);
      expect(mockRollback).toHaveBeenCalled();
      expect(mockRelease).toHaveBeenCalled();
    });

    it('should throw ConflictError if driver is INACTIVE', async () => {
      mockExecute.mockResolvedValueOnce([[{ id: 'veh-001', status: 'AVAILABLE', currentDriverId: null }]]);
      mockExecute.mockResolvedValueOnce([[{ id: 'drv-008', name: 'James Wilson', status: 'INACTIVE' }]]);

      await expect(
        VehicleService.assignVehicle('veh-001', 'drv-008')
      ).rejects.toThrow(ConflictError);

      expect(mockRollback).toHaveBeenCalled();
      expect(mockRelease).toHaveBeenCalled();
    });

    it('should throw ConflictError if driver previously assigned vehicle has an active trip', async () => {
      mockExecute.mockResolvedValueOnce([[{ id: 'veh-002', status: 'AVAILABLE', currentDriverId: null }]]);
      mockExecute.mockResolvedValueOnce([[{ id: 'drv-001', name: 'Alex Johnson', status: 'ACTIVE' }]]);
      mockExecute.mockResolvedValueOnce([[{ id: 'veh-001' }]]);
      mockExecute.mockResolvedValueOnce([[{ id: 'trp-active-99' }]]);

      await expect(
        VehicleService.assignVehicle('veh-002', 'drv-001')
      ).rejects.toThrow(ConflictError);

      expect(mockRollback).toHaveBeenCalled();
      expect(mockRelease).toHaveBeenCalled();
      expect(mockCommit).not.toHaveBeenCalled();
    });

    it('should throw NotFoundError if vehicle does not exist', async () => {
      mockExecute.mockResolvedValueOnce([[]]);

      await expect(
        VehicleService.assignVehicle('veh-999', 'drv-001')
      ).rejects.toThrow(NotFoundError);

      expect(mockRollback).toHaveBeenCalled();
      expect(mockRelease).toHaveBeenCalled();
    });
  });

  describe('unassignVehicle', () => {
    it('should throw ConflictError if vehicle has an active trip in progress', async () => {
      // Vehicle exists
      mockQuery.mockResolvedValueOnce([[{ id: 'veh-001', status: 'ASSIGNED' }]]);
      // Active trip check -> ACTIVE TRIP EXISTS
      mockQuery.mockResolvedValueOnce([[{ id: 'trp-active-1' }]]);

      await expect(
        VehicleService.unassignVehicle('veh-001')
      ).rejects.toThrow(ConflictError);
    });

    it('should unassign vehicle successfully if no active trips exist', async () => {
      // Vehicle exists
      mockQuery.mockResolvedValueOnce([[{ id: 'veh-001', status: 'ASSIGNED' }]]);
      // Active trip check -> None
      mockQuery.mockResolvedValueOnce([[]]);
      // Update query
      mockQuery.mockResolvedValueOnce([{ affectedRows: 1 }]);
      // Return unassigned vehicle
      mockQuery.mockResolvedValueOnce([
        [
          {
            id: 'veh-001',
            plateNumber: '7XYZ101',
            model: 'Model 3',
            make: 'Tesla',
            status: 'AVAILABLE',
            driverId: null,
          },
        ],
      ]);

      const result = await VehicleService.unassignVehicle('veh-001');
      expect(result.status).toBe('AVAILABLE');
      expect(result.currentDriver).toBeNull();
    });
  });

  describe('deleteVehicle', () => {
    it('should throw ConflictError if vehicle has an active trip', async () => {
      mockQuery.mockResolvedValueOnce([[{ id: 'veh-001' }]]);
      mockQuery.mockResolvedValueOnce([[{ id: 'trp-active-1' }]]);

      await expect(VehicleService.deleteVehicle('veh-001')).rejects.toThrow(ConflictError);
    });
  });
});
