import { jest, describe, it, expect, beforeEach } from '@jest/globals';

const mockQuery = jest.fn();

jest.unstable_mockModule('../../src/config/db.js', () => ({
  query: mockQuery,
  getConnection: jest.fn(),
  pool: {},
}));

const { VehicleService } = await import('../../src/services/vehicleService.js');
const { ConflictError, NotFoundError } = await import('../../src/utils/errors.js');

describe('VehicleService — Unit Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('assignVehicle', () => {
    it('should successfully assign vehicle to active driver', async () => {
      // 1. Vehicle check -> AVAILABLE
      mockQuery.mockResolvedValueOnce([
        [
          {
            id: 'veh-001',
            plateNumber: '7XYZ101',
            model: 'Model 3',
            make: 'Tesla',
            status: 'AVAILABLE',
            currentDriverId: null,
          },
        ],
      ]);

      // 2. Driver check -> ACTIVE
      mockQuery.mockResolvedValueOnce([
        [{ id: 'drv-001', name: 'Alex Johnson', status: 'ACTIVE' }],
      ]);

      // 3. Unassign driver's previous vehicles
      mockQuery.mockResolvedValueOnce([{ affectedRows: 0 }]);

      // 4. Update vehicle assignment
      mockQuery.mockResolvedValueOnce([{ affectedRows: 1 }]);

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

      expect(result.status).toBe('ASSIGNED');
      expect(result.currentDriver.id).toBe('drv-001');
    });

    it('should throw ConflictError if vehicle is under MAINTENANCE', async () => {
      mockQuery.mockResolvedValueOnce([
        [
          {
            id: 'veh-006',
            status: 'MAINTENANCE',
          },
        ],
      ]);

      await expect(
        VehicleService.assignVehicle('veh-006', 'drv-001')
      ).rejects.toThrow(ConflictError);
    });

    it('should throw ConflictError if driver is INACTIVE', async () => {
      mockQuery.mockResolvedValueOnce([
        [
          {
            id: 'veh-001',
            status: 'AVAILABLE',
          },
        ],
      ]);

      mockQuery.mockResolvedValueOnce([
        [{ id: 'drv-008', name: 'James Wilson', status: 'INACTIVE' }],
      ]);

      await expect(
        VehicleService.assignVehicle('veh-001', 'drv-008')
      ).rejects.toThrow(ConflictError);
    });

    it('should throw NotFoundError if vehicle does not exist', async () => {
      mockQuery.mockResolvedValueOnce([[]]);

      await expect(
        VehicleService.assignVehicle('veh-999', 'drv-001')
      ).rejects.toThrow(NotFoundError);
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
