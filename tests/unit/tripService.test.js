import { jest, describe, it, expect, beforeEach } from '@jest/globals';

// Set up mock connection and pool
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

const { TripService } = await import('../../src/services/tripService.js');
const { ConflictError, NotFoundError, BadRequestError } = await import('../../src/utils/errors.js');

describe('TripService — Unit Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('createTrip — Duplicate Active Trip Prevention', () => {
    it('should throw ConflictError if vehicle already has an ACTIVE trip', async () => {
      // 1. Vehicle query -> available
      mockExecute.mockResolvedValueOnce([[{ id: 'veh-001', model: 'Model 3', make: 'Tesla', status: 'AVAILABLE' }]]);
      // 2. Driver query -> active
      mockExecute.mockResolvedValueOnce([[{ id: 'drv-001', name: 'Alex Johnson', status: 'ACTIVE' }]]);
      // 3. Active trips for vehicle check -> FOUND AN ACTIVE TRIP!
      mockExecute.mockResolvedValueOnce([[{ id: 'trp-active-99', start_time: new Date() }]]);

      await expect(
        TripService.createTrip({
          vehicleId: 'veh-001',
          driverId: 'drv-001',
          startTime: new Date().toISOString(),
          status: 'ACTIVE',
        })
      ).rejects.toThrow(ConflictError);

      expect(mockBeginTransaction).toHaveBeenCalled();
      expect(mockRollback).toHaveBeenCalled();
      expect(mockRelease).toHaveBeenCalled();
      expect(mockCommit).not.toHaveBeenCalled();
    });

    it('should throw ConflictError if driver is already on an ACTIVE trip', async () => {
      // 1. Vehicle query -> available
      mockExecute.mockResolvedValueOnce([[{ id: 'veh-002', model: 'Transit', make: 'Ford', status: 'AVAILABLE' }]]);
      // 2. Driver query -> active
      mockExecute.mockResolvedValueOnce([[{ id: 'drv-002', name: 'Sarah Connor', status: 'ACTIVE' }]]);
      // 3. Active trips for vehicle check -> NONE
      mockExecute.mockResolvedValueOnce([[]]);
      // 4. Active trips for driver check -> FOUND ACTIVE TRIP FOR DRIVER!
      mockExecute.mockResolvedValueOnce([[{ id: 'trp-active-100', start_time: new Date() }]]);

      await expect(
        TripService.createTrip({
          vehicleId: 'veh-002',
          driverId: 'drv-002',
          startTime: new Date().toISOString(),
          status: 'ACTIVE',
        })
      ).rejects.toThrow(ConflictError);

      expect(mockRollback).toHaveBeenCalled();
      expect(mockRelease).toHaveBeenCalled();
    });

    it('should throw ConflictError if vehicle is in MAINTENANCE', async () => {
      mockExecute.mockResolvedValueOnce([[{ id: 'veh-003', model: 'Civic', make: 'Honda', status: 'MAINTENANCE' }]]);

      await expect(
        TripService.createTrip({
          vehicleId: 'veh-003',
          driverId: 'drv-001',
          startTime: new Date().toISOString(),
          status: 'ACTIVE',
        })
      ).rejects.toThrow(ConflictError);

      expect(mockRollback).toHaveBeenCalled();
      expect(mockRelease).toHaveBeenCalled();
    });

    it('should throw ConflictError if driver is INACTIVE', async () => {
      mockExecute.mockResolvedValueOnce([[{ id: 'veh-001', model: 'Model 3', make: 'Tesla', status: 'AVAILABLE' }]]);
      mockExecute.mockResolvedValueOnce([[{ id: 'drv-008', name: 'Inactive Driver', status: 'INACTIVE' }]]);

      await expect(
        TripService.createTrip({
          vehicleId: 'veh-001',
          driverId: 'drv-008',
          startTime: new Date().toISOString(),
          status: 'ACTIVE',
        })
      ).rejects.toThrow(ConflictError);

      expect(mockRollback).toHaveBeenCalled();
      expect(mockRelease).toHaveBeenCalled();
    });

    it('should successfully create an active trip when no active trips exist for vehicle or driver', async () => {
      // 1. Vehicle check -> OK
      mockExecute.mockResolvedValueOnce([[{ id: 'veh-001', model: 'Model 3', make: 'Tesla', status: 'AVAILABLE' }]]);
      // 2. Driver check -> OK
      mockExecute.mockResolvedValueOnce([[{ id: 'drv-001', name: 'Alex Johnson', status: 'ACTIVE' }]]);
      // 3. Vehicle active check -> Empty
      mockExecute.mockResolvedValueOnce([[]]);
      // 4. Driver active check -> Empty
      mockExecute.mockResolvedValueOnce([[]]);
      // 5. Insert trip
      mockExecute.mockResolvedValueOnce([{ insertId: 1 }]);
      // 6. Update vehicle status
      mockExecute.mockResolvedValueOnce([{ affectedRows: 1 }]);

      // Mock getTripById called at end
      mockQuery.mockResolvedValueOnce([
        [
          {
            id: 'mock-trip-uuid',
            vehicleId: 'veh-001',
            driverId: 'drv-001',
            startTime: '2026-11-28 10:00:00',
            endTime: null,
            distance: '25.00',
            fare: '50.00',
            status: 'ACTIVE',
            createdAt: new Date(),
            updatedAt: new Date(),
            driverName: 'Alex Johnson',
            driverEmail: 'alex@fleet.com',
            driverPhone: '555-0101',
            vehiclePlate: '7XYZ101',
            vehicleModel: 'Model 3',
            vehicleMake: 'Tesla',
          },
        ],
      ]);

      const result = await TripService.createTrip({
        vehicleId: 'veh-001',
        driverId: 'drv-001',
        startTime: '2026-11-28T10:00:00.000Z',
        distance: 25.0,
        fare: 50.0,
        status: 'ACTIVE',
      });

      expect(mockCommit).toHaveBeenCalled();
      expect(mockRelease).toHaveBeenCalled();
      expect(mockExecute.mock.calls[0][0]).toMatch(/FROM vehicles WHERE id = \? FOR UPDATE/i);
      expect(mockExecute.mock.calls[1][0]).toMatch(/FROM drivers WHERE id = \? FOR UPDATE/i);
      expect(result.id).toBe('mock-trip-uuid');
      expect(result.status).toBe('ACTIVE');
      expect(result.driver.name).toBe('Alex Johnson');
      expect(result.vehicle.plateNumber).toBe('7XYZ101');
    });

    it('should map DB uq_trips_active_vehicle ER_DUP_ENTRY to ConflictError and roll back', async () => {
      mockExecute.mockResolvedValueOnce([[{ id: 'veh-001', model: 'Model 3', make: 'Tesla', status: 'AVAILABLE' }]]);
      mockExecute.mockResolvedValueOnce([[{ id: 'drv-001', name: 'Alex Johnson', status: 'ACTIVE' }]]);
      mockExecute.mockResolvedValueOnce([[]]);
      mockExecute.mockResolvedValueOnce([[]]);

      const dupErr = new Error("Duplicate entry 'veh-001' for key 'trips.uq_trips_active_vehicle'");
      dupErr.code = 'ER_DUP_ENTRY';
      mockExecute.mockRejectedValueOnce(dupErr);

      await expect(
        TripService.createTrip({
          vehicleId: 'veh-001',
          driverId: 'drv-001',
          startTime: new Date().toISOString(),
          status: 'ACTIVE',
        })
      ).rejects.toThrow(ConflictError);

      expect(mockRollback).toHaveBeenCalled();
      expect(mockRelease).toHaveBeenCalled();
      expect(mockCommit).not.toHaveBeenCalled();
    });

    it('should map DB uq_trips_active_driver ER_DUP_ENTRY to ConflictError and roll back', async () => {
      mockExecute.mockResolvedValueOnce([[{ id: 'veh-001', model: 'Model 3', make: 'Tesla', status: 'AVAILABLE' }]]);
      mockExecute.mockResolvedValueOnce([[{ id: 'drv-001', name: 'Alex Johnson', status: 'ACTIVE' }]]);
      mockExecute.mockResolvedValueOnce([[]]);
      mockExecute.mockResolvedValueOnce([[]]);

      const dupErr = new Error("Duplicate entry 'drv-001' for key 'trips.uq_trips_active_driver'");
      dupErr.code = 'ER_DUP_ENTRY';
      mockExecute.mockRejectedValueOnce(dupErr);

      await expect(
        TripService.createTrip({
          vehicleId: 'veh-001',
          driverId: 'drv-001',
          startTime: new Date().toISOString(),
          status: 'ACTIVE',
        })
      ).rejects.toThrow(ConflictError);

      expect(mockRollback).toHaveBeenCalled();
      expect(mockRelease).toHaveBeenCalled();
      expect(mockCommit).not.toHaveBeenCalled();
    });
  });

  describe('getTripSummary — Aggregation Calculations', () => {
    it('should correctly return total distance, total fare, average fare, and top 5 drivers', async () => {
      // Overall totals query mock
      mockQuery.mockResolvedValueOnce([
        [
          {
            totalTrips: 10,
            totalDistance: '450.50',
            totalFare: '1200.00',
            averageFare: '120.00',
          },
        ],
      ]);

      // Top 5 drivers query mock
      mockQuery.mockResolvedValueOnce([
        [
          { driverId: 'd1', name: 'Driver 1', email: 'd1@test.com', phone: '111', tripCount: 4, totalFare: '500.00', totalDistance: '200.00' },
          { driverId: 'd2', name: 'Driver 2', email: 'd2@test.com', phone: '222', tripCount: 3, totalFare: '400.00', totalDistance: '150.00' },
          { driverId: 'd3', name: 'Driver 3', email: 'd3@test.com', phone: '333', tripCount: 2, totalFare: '200.00', totalDistance: '70.00' },
          { driverId: 'd4', name: 'Driver 4', email: 'd4@test.com', phone: '444', tripCount: 1, totalFare: '100.00', totalDistance: '30.50' },
        ],
      ]);

      const summary = await TripService.getTripSummary();

      expect(summary.totalTrips).toBe(10);
      expect(summary.totalDistance).toBe(450.5);
      expect(summary.totalFare).toBe(1200.0);
      expect(summary.averageFare).toBe(120.0);
      expect(summary.topDriversByFare).toHaveLength(4);
      expect(summary.topDriversByFare[0].rank).toBe(1);
      expect(summary.topDriversByFare[0].name).toBe('Driver 1');
      expect(summary.topDriversByFare[0].totalFare).toBe(500.0);
    });

    it('should gracefully handle 0 completed trips returning zeros instead of nulls', async () => {
      mockQuery.mockResolvedValueOnce([
        [
          {
            totalTrips: 0,
            totalDistance: '0.00',
            totalFare: '0.00',
            averageFare: '0.00',
          },
        ],
      ]);
      mockQuery.mockResolvedValueOnce([[]]);

      const summary = await TripService.getTripSummary();

      expect(summary.totalTrips).toBe(0);
      expect(summary.totalDistance).toBe(0);
      expect(summary.totalFare).toBe(0);
      expect(summary.averageFare).toBe(0);
      expect(summary.topDriversByFare).toEqual([]);
    });

    it('should use exclusive next-day bound when endDate is a date-only string', async () => {
      mockQuery.mockResolvedValueOnce([[{ totalTrips: 1, totalDistance: '10.00', totalFare: '25.00', averageFare: '25.00' }]]);
      mockQuery.mockResolvedValueOnce([[]]);

      await TripService.getTripSummary({ startDate: '2026-11-01', endDate: '2026-11-30' });

      expect(mockQuery.mock.calls[0][0]).toContain('start_time >= ? AND start_time < ?');
      expect(mockQuery.mock.calls[0][1]).toEqual(['2026-11-01 00:00:00', '2026-12-01 00:00:00']);
      expect(mockQuery.mock.calls[1][0]).toContain('t.start_time >= ? AND t.start_time < ?');
      expect(mockQuery.mock.calls[1][1]).toEqual(['2026-11-01 00:00:00', '2026-12-01 00:00:00']);
    });
  });

  describe('getTrips — Date Range Filtering', () => {
    it('should include the full endDate day for date-only strings and exact timestamp for ISO timestamps', async () => {
      mockQuery.mockResolvedValueOnce([[{ total: 0 }]]);
      mockQuery.mockResolvedValueOnce([[]]);

      await TripService.getTrips({ startDate: '2026-11-01', endDate: '2026-11-30' });

      expect(mockQuery.mock.calls[0][0]).toContain('t.start_time >= ? AND t.start_time < ?');
      expect(mockQuery.mock.calls[0][1]).toEqual(['2026-11-01 00:00:00', '2026-12-01 00:00:00']);

      jest.clearAllMocks();
      mockQuery.mockResolvedValueOnce([[{ total: 0 }]]);
      mockQuery.mockResolvedValueOnce([[]]);

      await TripService.getTrips({ endDate: '2026-11-30T15:30:00.000Z' });

      expect(mockQuery.mock.calls[0][0]).toContain('t.start_time <= ?');
      expect(mockQuery.mock.calls[0][1]).toEqual(['2026-11-30 15:30:00']);
    });
  });

  describe('updateTripStatus', () => {
    it('should throw NotFoundError and roll back if trip does not exist', async () => {
      mockExecute.mockResolvedValueOnce([[]]);

      await expect(
        TripService.updateTripStatus('trp-missing', { status: 'COMPLETED' })
      ).rejects.toThrow(NotFoundError);

      expect(mockBeginTransaction).toHaveBeenCalled();
      expect(mockRollback).toHaveBeenCalled();
      expect(mockRelease).toHaveBeenCalled();
      expect(mockCommit).not.toHaveBeenCalled();
    });

    it('should reject status update if trip is already COMPLETED', async () => {
      mockExecute.mockResolvedValueOnce([
        [
          {
            id: 'trp-done',
            vehicleId: 'veh-001',
            driverId: 'drv-001',
            status: 'COMPLETED',
            startTime: new Date('2026-11-28T10:00:00.000Z'),
          },
        ],
      ]);

      await expect(
        TripService.updateTripStatus('trp-done', { status: 'CANCELLED' })
      ).rejects.toThrow(ConflictError);

      expect(mockRollback).toHaveBeenCalled();
      expect(mockRelease).toHaveBeenCalled();
      expect(mockCommit).not.toHaveBeenCalled();
    });

    it('should throw BadRequestError if endTime is earlier than start_time', async () => {
      mockExecute.mockResolvedValueOnce([
        [
          {
            id: 'trp-active',
            vehicleId: 'veh-001',
            driverId: 'drv-001',
            status: 'ACTIVE',
            startTime: '2026-11-28T12:00:00.000Z',
          },
        ],
      ]);

      await expect(
        TripService.updateTripStatus('trp-active', {
          status: 'COMPLETED',
          endTime: '2026-11-28T10:00:00.000Z',
        })
      ).rejects.toThrow(BadRequestError);

      expect(mockRollback).toHaveBeenCalled();
      expect(mockRelease).toHaveBeenCalled();
    });

    it.each(['COMPLETED', 'CANCELLED'])(
      'should mark ACTIVE trip as %s, release vehicle back to AVAILABLE, and commit',
      async (targetStatus) => {
        mockExecute.mockResolvedValueOnce([
          [
            {
              id: 'trp-active',
              vehicleId: 'veh-001',
              driverId: 'drv-001',
              status: 'ACTIVE',
              startTime: '2026-11-28T10:00:00.000Z',
            },
          ],
        ]);
        mockExecute.mockResolvedValueOnce([{ affectedRows: 1 }]);
        mockExecute.mockResolvedValueOnce([{ affectedRows: 1 }]);

        mockQuery.mockResolvedValueOnce([
          [
            {
              id: 'trp-active',
              vehicleId: 'veh-001',
              driverId: 'drv-001',
              startTime: '2026-11-28 10:00:00',
              endTime: '2026-11-28 11:30:00',
              distance: '30.00',
              fare: '75.00',
              status: targetStatus,
              createdAt: new Date(),
              updatedAt: new Date(),
              driverName: 'Alex Johnson',
              driverEmail: 'alex@fleet.com',
              driverPhone: '555-0101',
              vehiclePlate: '7XYZ101',
              vehicleModel: 'Model 3',
              vehicleMake: 'Tesla',
            },
          ],
        ]);

        const updated = await TripService.updateTripStatus('trp-active', {
          status: targetStatus,
          endTime: '2026-11-28T11:30:00.000Z',
          distance: 30,
          fare: 75,
        });

        expect(mockExecute.mock.calls[0][0]).toMatch(/FROM trips WHERE id = \? FOR UPDATE/i);
        expect(mockExecute.mock.calls[2][0]).toMatch(/UPDATE vehicles SET status = 'AVAILABLE', current_driver_id = NULL/i);
        expect(mockExecute.mock.calls[2][1]).toEqual(['veh-001']);
        expect(mockCommit).toHaveBeenCalled();
        expect(mockRelease).toHaveBeenCalled();
        expect(updated.status).toBe(targetStatus);
      }
    );
  });
});
