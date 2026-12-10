import { jest, describe, it, expect, beforeEach } from '@jest/globals';

const mockTxConn = { id: 'mock-tx-connection' };
const mockWithTransaction = jest.fn(async (fn) => fn(mockTxConn));

const mockVehicleRepository = {
  findById: jest.fn(),
  findByIdForUpdate: jest.fn(),
  findByPlate: jest.fn(),
  findByDriverIdForUpdate: jest.fn(),
  findAll: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  assignDriver: jest.fn(),
  unassignByVehicleId: jest.fn(),
  unassignByDriverId: jest.fn(),
  releaseIfNotMaintenance: jest.fn(),
  deleteById: jest.fn(),
};

const mockDriverRepository = {
  findByIdForUpdate: jest.fn(),
};

const mockTripRepository = {
  findActiveByVehicleId: jest.fn(),
};

jest.unstable_mockModule('../../src/config/db.js', () => ({
  withTransaction: mockWithTransaction,
  executeQuery: jest.fn(),
  query: jest.fn(),
  getConnection: jest.fn(),
  pool: {},
}));

jest.unstable_mockModule('../../src/repositories/vehicleRepository.js', () => ({
  VehicleRepository: mockVehicleRepository,
}));

jest.unstable_mockModule('../../src/repositories/driverRepository.js', () => ({
  DriverRepository: mockDriverRepository,
}));

jest.unstable_mockModule('../../src/repositories/tripRepository.js', () => ({
  TripRepository: mockTripRepository,
}));

const { VehicleService } = await import('../../src/services/vehicleService.js');
const { ConflictError, NotFoundError } = await import('../../src/utils/errors.js');

describe('VehicleService — Unit Tests (Mocked Repositories)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createVehicle', () => {
    it('should create vehicle with currentDriverId atomically and unassign driver previous vehicle', async () => {
      mockVehicleRepository.findByPlate.mockResolvedValueOnce(null);
      mockDriverRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'drv-001',
        name: 'Alex Johnson',
        status: 'ACTIVE',
      });
      mockVehicleRepository.findByDriverIdForUpdate.mockResolvedValueOnce([{ id: 'veh-old' }]);
      mockTripRepository.findActiveByVehicleId.mockResolvedValueOnce(null);
      mockVehicleRepository.unassignByVehicleId.mockResolvedValueOnce();
      mockVehicleRepository.create.mockResolvedValueOnce();
      mockVehicleRepository.findById.mockResolvedValueOnce({
        id: 'veh-new',
        status: 'ASSIGNED',
        currentDriver: { id: 'drv-001', name: 'Alex Johnson' },
      });

      const result = await VehicleService.createVehicle({
        plateNumber: '8ABC999',
        model: 'Model Y',
        make: 'Tesla',
        year: 2025,
        currentDriverId: 'drv-001',
      });

      expect(mockWithTransaction).toHaveBeenCalledTimes(1);
      expect(mockVehicleRepository.unassignByVehicleId).toHaveBeenCalledWith('veh-old', mockTxConn);
      expect(mockVehicleRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          plateNumber: '8ABC999',
          status: 'ASSIGNED',
          currentDriverId: 'drv-001',
        }),
        mockTxConn
      );
      expect(result.status).toBe('ASSIGNED');
      expect(result.currentDriver.id).toBe('drv-001');
    });

    it('should fail createVehicle if driver previous vehicle has an active trip', async () => {
      mockVehicleRepository.findByPlate.mockResolvedValueOnce(null);
      mockDriverRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'drv-001',
        name: 'Alex Johnson',
        status: 'ACTIVE',
      });
      mockVehicleRepository.findByDriverIdForUpdate.mockResolvedValueOnce([{ id: 'veh-old' }]);
      mockTripRepository.findActiveByVehicleId.mockResolvedValueOnce({ id: 'trp-active-1' });

      await expect(
        VehicleService.createVehicle({
          plateNumber: '8ABC999',
          model: 'Model Y',
          make: 'Tesla',
          year: 2025,
          currentDriverId: 'drv-001',
        })
      ).rejects.toThrow(ConflictError);

      expect(mockVehicleRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('assignVehicle', () => {
    it('should successfully assign vehicle to active driver inside a transaction', async () => {
      mockVehicleRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'veh-001',
        status: 'AVAILABLE',
        currentDriverId: null,
      });
      mockDriverRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'drv-001',
        name: 'Alex Johnson',
        status: 'ACTIVE',
      });
      mockVehicleRepository.findByDriverIdForUpdate.mockResolvedValueOnce([]);
      mockVehicleRepository.assignDriver.mockResolvedValueOnce();
      mockVehicleRepository.findById.mockResolvedValueOnce({
        id: 'veh-001',
        status: 'ASSIGNED',
        currentDriver: { id: 'drv-001', name: 'Alex Johnson' },
      });

      const result = await VehicleService.assignVehicle('veh-001', 'drv-001');

      expect(mockWithTransaction).toHaveBeenCalledTimes(1);
      expect(mockVehicleRepository.assignDriver).toHaveBeenCalledWith('veh-001', 'drv-001', mockTxConn);
      expect(result.status).toBe('ASSIGNED');
      expect(result.currentDriver.id).toBe('drv-001');
    });

    it('should throw ConflictError if vehicle is under MAINTENANCE', async () => {
      mockVehicleRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'veh-006',
        status: 'MAINTENANCE',
        currentDriverId: null,
      });

      await expect(VehicleService.assignVehicle('veh-006', 'drv-001')).rejects.toThrow(ConflictError);

      expect(mockDriverRepository.findByIdForUpdate).not.toHaveBeenCalled();
      expect(mockVehicleRepository.assignDriver).not.toHaveBeenCalled();
    });

    it('should throw ConflictError if target vehicle has an active trip with another driver', async () => {
      mockVehicleRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'veh-001',
        status: 'ASSIGNED',
        currentDriverId: 'drv-other',
      });
      mockTripRepository.findActiveByVehicleId.mockResolvedValueOnce({ id: 'trp-active-1' });

      await expect(VehicleService.assignVehicle('veh-001', 'drv-001')).rejects.toThrow(ConflictError);

      expect(mockTripRepository.findActiveByVehicleId).toHaveBeenCalledWith(
        'veh-001',
        { forUpdate: true },
        mockTxConn
      );
      expect(mockDriverRepository.findByIdForUpdate).not.toHaveBeenCalled();
    });

    it('should throw ConflictError if driver is INACTIVE', async () => {
      mockVehicleRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'veh-001',
        status: 'AVAILABLE',
        currentDriverId: null,
      });
      mockDriverRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'drv-008',
        name: 'James Wilson',
        status: 'INACTIVE',
      });

      await expect(VehicleService.assignVehicle('veh-001', 'drv-008')).rejects.toThrow(ConflictError);
    });

    it('should throw ConflictError if driver previously assigned vehicle has an active trip', async () => {
      mockVehicleRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'veh-002',
        status: 'AVAILABLE',
        currentDriverId: null,
      });
      mockDriverRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'drv-001',
        name: 'Alex Johnson',
        status: 'ACTIVE',
      });
      mockVehicleRepository.findByDriverIdForUpdate.mockResolvedValueOnce([{ id: 'veh-001' }]);
      mockTripRepository.findActiveByVehicleId.mockResolvedValueOnce({ id: 'trp-active-99' });

      await expect(VehicleService.assignVehicle('veh-002', 'drv-001')).rejects.toThrow(ConflictError);

      expect(mockVehicleRepository.assignDriver).not.toHaveBeenCalled();
    });

    it('should throw NotFoundError if vehicle does not exist', async () => {
      mockVehicleRepository.findByIdForUpdate.mockResolvedValueOnce(null);

      await expect(VehicleService.assignVehicle('veh-999', 'drv-001')).rejects.toThrow(NotFoundError);
    });
  });

  describe('unassignVehicle', () => {
    it('should throw ConflictError if vehicle has an active trip in progress', async () => {
      mockVehicleRepository.findById.mockResolvedValueOnce({ id: 'veh-001', status: 'ASSIGNED' });
      mockTripRepository.findActiveByVehicleId.mockResolvedValueOnce({ id: 'trp-active-1' });

      await expect(VehicleService.unassignVehicle('veh-001')).rejects.toThrow(ConflictError);
    });

    it('should unassign vehicle successfully if no active trips exist', async () => {
      mockVehicleRepository.findById
        .mockResolvedValueOnce({ id: 'veh-001', status: 'ASSIGNED' })
        .mockResolvedValueOnce({ id: 'veh-001', status: 'AVAILABLE', currentDriver: null });
      mockTripRepository.findActiveByVehicleId.mockResolvedValueOnce(null);
      mockVehicleRepository.unassignByVehicleId.mockResolvedValueOnce();

      const result = await VehicleService.unassignVehicle('veh-001');
      expect(mockVehicleRepository.unassignByVehicleId).toHaveBeenCalledWith('veh-001');
      expect(result.status).toBe('AVAILABLE');
      expect(result.currentDriver).toBeNull();
    });
  });

  describe('deleteVehicle', () => {
    it('should throw ConflictError if vehicle has an active trip', async () => {
      mockVehicleRepository.findById.mockResolvedValueOnce({ id: 'veh-001' });
      mockTripRepository.findActiveByVehicleId.mockResolvedValueOnce({ id: 'trp-active-1' });

      await expect(VehicleService.deleteVehicle('veh-001')).rejects.toThrow(ConflictError);
      expect(mockVehicleRepository.deleteById).not.toHaveBeenCalled();
    });
  });
});
