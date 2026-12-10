import { jest, describe, it, expect, beforeEach } from '@jest/globals';

const mockExecuteQuery = jest.fn();

jest.unstable_mockModule('../../src/config/db.js', () => ({
  executeQuery: mockExecuteQuery,
  query: jest.fn(),
  getConnection: jest.fn(),
  withTransaction: jest.fn(),
  pool: {},
}));

const { VehicleRepository } = await import('../../src/repositories/vehicleRepository.js');

describe('VehicleRepository — SQL & Mapping Unit Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('findByIdForUpdate should lock the vehicle row with FOR UPDATE', async () => {
    const conn = { id: 'tx-conn' };
    mockExecuteQuery.mockResolvedValueOnce([
      [{ id: 'veh-001', model: 'Model 3', make: 'Tesla', status: 'AVAILABLE', currentDriverId: null }],
    ]);

    const vehicle = await VehicleRepository.findByIdForUpdate('veh-001', conn);

    expect(mockExecuteQuery).toHaveBeenCalledWith(
      expect.stringMatching(/FROM vehicles WHERE id = \? FOR UPDATE/i),
      ['veh-001'],
      conn
    );
    expect(vehicle).toEqual({
      id: 'veh-001',
      model: 'Model 3',
      make: 'Tesla',
      status: 'AVAILABLE',
      currentDriverId: null,
    });
  });

  it('findByDriverIdForUpdate should exclude excludeVehicleId when provided', async () => {
    const conn = { id: 'tx-conn' };
    mockExecuteQuery.mockResolvedValueOnce([[{ id: 'veh-old' }]]);
    mockExecuteQuery.mockResolvedValueOnce([[]]);

    const withExclude = await VehicleRepository.findByDriverIdForUpdate('drv-001', 'veh-002', conn);
    const withoutExclude = await VehicleRepository.findByDriverIdForUpdate('drv-001', null, conn);

    expect(withExclude).toEqual([{ id: 'veh-old' }]);
    expect(withoutExclude).toEqual([]);
    expect(mockExecuteQuery.mock.calls[0]).toEqual([
      'SELECT id FROM vehicles WHERE current_driver_id = ? AND id != ? FOR UPDATE',
      ['drv-001', 'veh-002'],
      conn,
    ]);
    expect(mockExecuteQuery.mock.calls[1]).toEqual([
      'SELECT id FROM vehicles WHERE current_driver_id = ? FOR UPDATE',
      ['drv-001'],
      conn,
    ]);
  });

  it('findById should format nested currentDriver object or null', async () => {
    mockExecuteQuery.mockResolvedValueOnce([
      [
        {
          id: 'veh-001',
          plateNumber: '7XYZ101',
          model: 'Model 3',
          make: 'Tesla',
          year: 2023,
          status: 'ASSIGNED',
          driverId: 'drv-001',
          driverName: 'Alex Johnson',
          driverEmail: 'alex@fleet.com',
          driverPhone: '555-0101',
        },
      ],
    ]);

    const assigned = await VehicleRepository.findById('veh-001');
    expect(assigned.currentDriver).toEqual({
      id: 'drv-001',
      name: 'Alex Johnson',
      email: 'alex@fleet.com',
      phone: '555-0101',
    });

    mockExecuteQuery.mockResolvedValueOnce([
      [
        {
          id: 'veh-004',
          plateNumber: '7XYZ104',
          model: 'Bolt EV',
          make: 'Chevrolet',
          year: 2023,
          status: 'AVAILABLE',
          driverId: null,
        },
      ],
    ]);

    const unassigned = await VehicleRepository.findById('veh-004');
    expect(unassigned.currentDriver).toBeNull();
  });

  it('releaseIfNotMaintenance should preserve vehicles in MAINTENANCE status', async () => {
    const conn = { id: 'tx-conn' };
    mockExecuteQuery.mockResolvedValueOnce([{ affectedRows: 1 }]);

    await VehicleRepository.releaseIfNotMaintenance('veh-001', conn);

    expect(mockExecuteQuery).toHaveBeenCalledWith(
      "UPDATE vehicles SET status = 'AVAILABLE', current_driver_id = NULL WHERE id = ? AND status != 'MAINTENANCE'",
      ['veh-001'],
      conn
    );
  });
});
