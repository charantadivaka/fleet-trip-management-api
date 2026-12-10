import { jest, describe, it, expect, beforeEach } from '@jest/globals';

const mockTxConn = { id: 'mock-tx-connection' };
const mockWithTransaction = jest.fn(async (fn) => fn(mockTxConn));

const mockTripRepository = {
  findById: jest.fn(),
  findByIdForUpdate: jest.fn(),
  findActiveByVehicleId: jest.fn(),
  findActiveByDriverId: jest.fn(),
  findAll: jest.fn(),
  getSummaryStats: jest.fn(),
  getTopDriversByFare: jest.fn(),
  create: jest.fn(),
  updateStatus: jest.fn(),
  deleteById: jest.fn(),
};

const mockVehicleRepository = {
  findByIdForUpdate: jest.fn(),
  assignDriver: jest.fn(),
  releaseIfNotMaintenance: jest.fn(),
};

const mockDriverRepository = {
  findByIdForUpdate: jest.fn(),
};

jest.unstable_mockModule('../../src/config/db.js', () => ({
  withTransaction: mockWithTransaction,
  executeQuery: jest.fn(),
  query: jest.fn(),
  getConnection: jest.fn(),
  pool: {},
}));

jest.unstable_mockModule('../../src/repositories/tripRepository.js', () => ({
  TripRepository: mockTripRepository,
}));

jest.unstable_mockModule('../../src/repositories/vehicleRepository.js', () => ({
  VehicleRepository: mockVehicleRepository,
}));

jest.unstable_mockModule('../../src/repositories/driverRepository.js', () => ({
  DriverRepository: mockDriverRepository,
}));

const { TripService } = await import('../../src/services/tripService.js');
const { ConflictError, NotFoundError, BadRequestError } = await import('../../src/utils/errors.js');

describe('TripService — Unit Tests (Mocked Repositories)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createTrip — Duplicate Active Trip Prevention', () => {
    it('should throw ConflictError if vehicle already has an ACTIVE trip', async () => {
      mockVehicleRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'veh-001',
        model: 'Model 3',
        make: 'Tesla',
        status: 'AVAILABLE',
      });
      mockDriverRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'drv-001',
        name: 'Alex Johnson',
        status: 'ACTIVE',
      });
      mockTripRepository.findActiveByVehicleId.mockResolvedValueOnce({
        id: 'trp-active-99',
        startTime: new Date(),
      });

      await expect(
        TripService.createTrip({
          vehicleId: 'veh-001',
          driverId: 'drv-001',
          startTime: new Date().toISOString(),
          status: 'ACTIVE',
        })
      ).rejects.toThrow(ConflictError);

      expect(mockWithTransaction).toHaveBeenCalledTimes(1);
      expect(mockTripRepository.findActiveByVehicleId).toHaveBeenCalledWith(
        'veh-001',
        { forUpdate: true },
        mockTxConn
      );
      expect(mockTripRepository.create).not.toHaveBeenCalled();
    });

    it('should throw ConflictError if driver is already on an ACTIVE trip', async () => {
      mockVehicleRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'veh-002',
        model: 'Transit',
        make: 'Ford',
        status: 'AVAILABLE',
      });
      mockDriverRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'drv-002',
        name: 'Sarah Connor',
        status: 'ACTIVE',
      });
      mockTripRepository.findActiveByVehicleId.mockResolvedValueOnce(null);
      mockTripRepository.findActiveByDriverId.mockResolvedValueOnce({
        id: 'trp-active-100',
        startTime: new Date(),
      });

      await expect(
        TripService.createTrip({
          vehicleId: 'veh-002',
          driverId: 'drv-002',
          startTime: new Date().toISOString(),
          status: 'ACTIVE',
        })
      ).rejects.toThrow(ConflictError);

      expect(mockTripRepository.findActiveByDriverId).toHaveBeenCalledWith(
        'drv-002',
        { forUpdate: true },
        mockTxConn
      );
      expect(mockTripRepository.create).not.toHaveBeenCalled();
    });

    it('should throw ConflictError if vehicle is in MAINTENANCE', async () => {
      mockVehicleRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'veh-003',
        model: 'Civic',
        make: 'Honda',
        status: 'MAINTENANCE',
      });

      await expect(
        TripService.createTrip({
          vehicleId: 'veh-003',
          driverId: 'drv-001',
          startTime: new Date().toISOString(),
          status: 'ACTIVE',
        })
      ).rejects.toThrow(ConflictError);

      expect(mockDriverRepository.findByIdForUpdate).not.toHaveBeenCalled();
    });

    it('should throw ConflictError if driver is INACTIVE', async () => {
      mockVehicleRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'veh-001',
        model: 'Model 3',
        make: 'Tesla',
        status: 'AVAILABLE',
      });
      mockDriverRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'drv-008',
        name: 'Inactive Driver',
        status: 'INACTIVE',
      });

      await expect(
        TripService.createTrip({
          vehicleId: 'veh-001',
          driverId: 'drv-008',
          startTime: new Date().toISOString(),
          status: 'ACTIVE',
        })
      ).rejects.toThrow(ConflictError);

      expect(mockTripRepository.create).not.toHaveBeenCalled();
    });

    it('should successfully create an active trip and assign the vehicle inside the transaction', async () => {
      mockVehicleRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'veh-001',
        model: 'Model 3',
        make: 'Tesla',
        status: 'AVAILABLE',
      });
      mockDriverRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'drv-001',
        name: 'Alex Johnson',
        status: 'ACTIVE',
      });
      mockTripRepository.findActiveByVehicleId.mockResolvedValueOnce(null);
      mockTripRepository.findActiveByDriverId.mockResolvedValueOnce(null);
      mockTripRepository.create.mockResolvedValueOnce();
      mockVehicleRepository.assignDriver.mockResolvedValueOnce();
      mockTripRepository.findById.mockResolvedValueOnce({
        id: 'mock-trip-uuid',
        status: 'ACTIVE',
        driver: { id: 'drv-001', name: 'Alex Johnson' },
        vehicle: { id: 'veh-001', plateNumber: '7XYZ101' },
      });

      const result = await TripService.createTrip({
        vehicleId: 'veh-001',
        driverId: 'drv-001',
        startTime: '2026-11-28T10:00:00.000Z',
        distance: 25.0,
        fare: 50.0,
        status: 'ACTIVE',
      });

      expect(mockTripRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          vehicleId: 'veh-001',
          driverId: 'drv-001',
          status: 'ACTIVE',
        }),
        mockTxConn
      );
      expect(mockVehicleRepository.assignDriver).toHaveBeenCalledWith('veh-001', 'drv-001', mockTxConn);
      expect(result.id).toBe('mock-trip-uuid');
      expect(result.driver.name).toBe('Alex Johnson');
    });

    it.each([
      ['uq_trips_active_vehicle', /Vehicle 'veh-001' already has an active trip/],
      ['uq_trips_active_driver', /Driver 'drv-001' is already assigned to an active trip/],
    ])('should map DB %s ER_DUP_ENTRY to ConflictError', async (constraintKey, expectedPattern) => {
      mockVehicleRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'veh-001',
        model: 'Model 3',
        make: 'Tesla',
        status: 'AVAILABLE',
      });
      mockDriverRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'drv-001',
        name: 'Alex Johnson',
        status: 'ACTIVE',
      });
      mockTripRepository.findActiveByVehicleId.mockResolvedValueOnce(null);
      mockTripRepository.findActiveByDriverId.mockResolvedValueOnce(null);

      const dupErr = new Error(`Duplicate entry for key 'trips.${constraintKey}'`);
      dupErr.code = 'ER_DUP_ENTRY';
      mockTripRepository.create.mockRejectedValueOnce(dupErr);

      await expect(
        TripService.createTrip({
          vehicleId: 'veh-001',
          driverId: 'drv-001',
          startTime: new Date().toISOString(),
          status: 'ACTIVE',
        })
      ).rejects.toThrow(expectedPattern);
    });
  });

  describe('getTripSummary & getTrips', () => {
    it('should combine summary stats and top 5 drivers from TripRepository', async () => {
      mockTripRepository.getSummaryStats.mockResolvedValueOnce({
        totalTrips: 10,
        totalDistance: 450.5,
        totalFare: 1200,
        averageFare: 120,
      });
      mockTripRepository.getTopDriversByFare.mockResolvedValueOnce([
        { rank: 1, driverId: 'd1', name: 'Driver 1', totalFare: 500 },
      ]);

      const summary = await TripService.getTripSummary({ startDate: '2026-11-01', endDate: '2026-11-30' });

      expect(mockTripRepository.getSummaryStats).toHaveBeenCalledWith({
        startDate: '2026-11-01',
        endDate: '2026-11-30',
      });
      expect(mockTripRepository.getTopDriversByFare).toHaveBeenCalledWith({
        startDate: '2026-11-01',
        endDate: '2026-11-30',
        limit: 5,
      });
      expect(summary.totalTrips).toBe(10);
      expect(summary.topDriversByFare[0].rank).toBe(1);
    });

    it('should forward filters and default pagination to TripRepository.findAll', async () => {
      mockTripRepository.findAll.mockResolvedValueOnce({ trips: [], total: 0 });

      const res = await TripService.getTrips({ status: 'COMPLETED' });

      expect(mockTripRepository.findAll).toHaveBeenCalledWith({
        status: 'COMPLETED',
        page: 1,
        limit: 10,
      });
      expect(res).toEqual({ trips: [], total: 0, page: 1, limit: 10 });
    });
  });

  describe('updateTripStatus', () => {
    it('should throw NotFoundError if trip does not exist', async () => {
      mockTripRepository.findByIdForUpdate.mockResolvedValueOnce(null);

      await expect(
        TripService.updateTripStatus('trp-missing', { status: 'COMPLETED' })
      ).rejects.toThrow(NotFoundError);

      expect(mockTripRepository.updateStatus).not.toHaveBeenCalled();
    });

    it('should reject status update if trip is already COMPLETED', async () => {
      mockTripRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'trp-done',
        vehicleId: 'veh-001',
        driverId: 'drv-001',
        status: 'COMPLETED',
        startTime: new Date('2026-11-28T10:00:00.000Z'),
      });

      await expect(
        TripService.updateTripStatus('trp-done', { status: 'CANCELLED' })
      ).rejects.toThrow(ConflictError);
    });

    it('should throw BadRequestError if endTime is earlier than startTime', async () => {
      mockTripRepository.findByIdForUpdate.mockResolvedValueOnce({
        id: 'trp-active',
        vehicleId: 'veh-001',
        driverId: 'drv-001',
        status: 'ACTIVE',
        startTime: '2026-11-28T12:00:00.000Z',
      });

      await expect(
        TripService.updateTripStatus('trp-active', {
          status: 'COMPLETED',
          endTime: '2026-11-28T10:00:00.000Z',
        })
      ).rejects.toThrow(BadRequestError);
    });

    it.each(['COMPLETED', 'CANCELLED'])(
      'should mark ACTIVE trip as %s and release vehicle back to AVAILABLE',
      async (targetStatus) => {
        mockTripRepository.findByIdForUpdate.mockResolvedValueOnce({
          id: 'trp-active',
          vehicleId: 'veh-001',
          driverId: 'drv-001',
          status: 'ACTIVE',
          startTime: '2026-11-28T10:00:00.000Z',
        });
        mockTripRepository.updateStatus.mockResolvedValueOnce();
        mockVehicleRepository.releaseIfNotMaintenance.mockResolvedValueOnce();
        mockTripRepository.findById.mockResolvedValueOnce({
          id: 'trp-active',
          status: targetStatus,
        });

        const updated = await TripService.updateTripStatus('trp-active', {
          status: targetStatus,
          endTime: '2026-11-28T11:30:00.000Z',
          distance: 30,
          fare: 75,
        });

        expect(mockTripRepository.updateStatus).toHaveBeenCalledWith(
          'trp-active',
          {
            status: targetStatus,
            endTime: new Date('2026-11-28T11:30:00.000Z'),
            distance: 30,
            fare: 75,
          },
          mockTxConn
        );
        expect(mockVehicleRepository.releaseIfNotMaintenance).toHaveBeenCalledWith('veh-001', mockTxConn);
        expect(updated.status).toBe(targetStatus);
      }
    );
  });
});
