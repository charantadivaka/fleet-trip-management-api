import { jest, describe, it, expect, beforeEach } from '@jest/globals';

const mockExecuteQuery = jest.fn();

jest.unstable_mockModule('../../src/config/db.js', () => ({
  executeQuery: mockExecuteQuery,
  query: jest.fn(),
  getConnection: jest.fn(),
  withTransaction: jest.fn(),
  pool: {},
}));

const { TripRepository } = await import('../../src/repositories/tripRepository.js');

describe('TripRepository — SQL & Mapping Unit Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('findByIdForUpdate should query trips with FOR UPDATE on the passed connection', async () => {
    const conn = { id: 'tx-conn' };
    mockExecuteQuery.mockResolvedValueOnce([
      [{ id: 'trp-1', vehicleId: 'veh-1', driverId: 'drv-1', startTime: '2026-11-28 10:00:00', status: 'ACTIVE' }],
    ]);

    const row = await TripRepository.findByIdForUpdate('trp-1', conn);

    expect(mockExecuteQuery).toHaveBeenCalledWith(
      expect.stringMatching(/FROM trips WHERE id = \? FOR UPDATE/i),
      ['trp-1'],
      conn
    );
    expect(row.vehicleId).toBe('veh-1');
  });

  it('findActiveByVehicleId and findActiveByDriverId should append FOR UPDATE when requested', async () => {
    const conn = { id: 'tx-conn' };
    mockExecuteQuery.mockResolvedValueOnce([[{ id: 'trp-1', startTime: '2026-11-28 10:00:00' }]]);
    mockExecuteQuery.mockResolvedValueOnce([[]]);

    const vehTrip = await TripRepository.findActiveByVehicleId('veh-1', { forUpdate: true }, conn);
    const drvTrip = await TripRepository.findActiveByDriverId('drv-1', { forUpdate: false }, conn);

    expect(vehTrip).toEqual({ id: 'trp-1', startTime: '2026-11-28 10:00:00' });
    expect(drvTrip).toBeNull();
    expect(mockExecuteQuery.mock.calls[0][0]).toMatch(/vehicle_id = \? AND status = 'ACTIVE' LIMIT 1 FOR UPDATE/i);
    expect(mockExecuteQuery.mock.calls[1][0]).toMatch(/driver_id = \? AND status = 'ACTIVE' LIMIT 1$/i);
  });

  it('findAll should use exclusive next-day bound for date-only endDate and <= for ISO timestamps', async () => {
    mockExecuteQuery.mockResolvedValueOnce([[{ total: 1 }]]);
    mockExecuteQuery.mockResolvedValueOnce([
      [
        {
          id: 'trp-1',
          vehicleId: 'veh-1',
          driverId: 'drv-1',
          startTime: '2026-11-30 22:00:00',
          endTime: '2026-11-30 23:00:00',
          distance: '12.50',
          fare: '40.00',
          status: 'COMPLETED',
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

    const res = await TripRepository.findAll({ startDate: '2026-11-01', endDate: '2026-11-30' });

    expect(mockExecuteQuery.mock.calls[0][0]).toContain('t.start_time >= ? AND t.start_time < ?');
    expect(mockExecuteQuery.mock.calls[0][1]).toEqual(['2026-11-01 00:00:00', '2026-12-01 00:00:00']);
    expect(res.total).toBe(1);
    expect(res.trips[0].distance).toBe(12.5);
    expect(res.trips[0].fare).toBe(40);
    expect(res.trips[0].driver.name).toBe('Alex Johnson');

    jest.clearAllMocks();
    mockExecuteQuery.mockResolvedValueOnce([[{ total: 0 }]]);
    mockExecuteQuery.mockResolvedValueOnce([[]]);

    await TripRepository.findAll({ endDate: '2026-11-30T15:30:00.000Z' });

    expect(mockExecuteQuery.mock.calls[0][0]).toContain('t.start_time <= ?');
    expect(mockExecuteQuery.mock.calls[0][1]).toEqual(['2026-11-30 15:30:00']);
  });

  it('getSummaryStats and getTopDriversByFare should normalize numeric totals and rank drivers', async () => {
    mockExecuteQuery.mockResolvedValueOnce([
      [{ totalTrips: 10, totalDistance: '450.50', totalFare: '1200.00', averageFare: '120.00' }],
    ]);
    mockExecuteQuery.mockResolvedValueOnce([
      [
        { driverId: 'd1', name: 'Driver 1', email: 'd1@test.com', phone: '111', tripCount: 4, totalFare: '500.00', totalDistance: '200.00' },
        { driverId: 'd2', name: 'Driver 2', email: 'd2@test.com', phone: '222', tripCount: 3, totalFare: '400.00', totalDistance: '150.00' },
      ],
    ]);

    const stats = await TripRepository.getSummaryStats({ startDate: '2026-11-01', endDate: '2026-11-30' });
    const topDrivers = await TripRepository.getTopDriversByFare({ startDate: '2026-11-01', endDate: '2026-11-30', limit: 5 });

    expect(mockExecuteQuery.mock.calls[0][0]).toContain('start_time >= ? AND start_time < ?');
    expect(mockExecuteQuery.mock.calls[1][0]).toContain('t.start_time >= ? AND t.start_time < ?');
    expect(stats).toEqual({
      totalTrips: 10,
      totalDistance: 450.5,
      totalFare: 1200,
      averageFare: 120,
    });
    expect(topDrivers).toHaveLength(2);
    expect(topDrivers[0]).toMatchObject({ rank: 1, driverId: 'd1', totalFare: 500, tripCount: 4 });
  });

  it('updateStatus should update trips row with formatted end_time on the given connection', async () => {
    const conn = { id: 'tx-conn' };
    mockExecuteQuery.mockResolvedValueOnce([{ affectedRows: 1 }]);

    await TripRepository.updateStatus(
      'trp-1',
      { status: 'COMPLETED', endTime: new Date('2026-11-28T11:30:00.000Z'), distance: 30, fare: 75 },
      conn
    );

    expect(mockExecuteQuery).toHaveBeenCalledWith(
      'UPDATE trips SET status = ?, end_time = ?, distance = ?, fare = ? WHERE id = ?',
      ['COMPLETED', '2026-11-28 11:30:00', 30, 75, 'trp-1'],
      conn
    );
  });
});
