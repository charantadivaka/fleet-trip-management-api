import { jest, describe, it, expect, beforeEach } from '@jest/globals';

const mockPing = jest.fn();
const mockRelease = jest.fn();
const mockGetConnection = jest.fn();
const mockEnd = jest.fn();
const mockExecute = jest.fn();

const mockPool = {
  getConnection: mockGetConnection,
  end: mockEnd,
  execute: mockExecute,
};

jest.unstable_mockModule('mysql2/promise', () => ({
  default: {
    createPool: jest.fn(() => mockPool),
  },
}));

const { testConnection, closePool } = await import('../../src/config/db.js');

describe('Database Pool Helpers (src/config/db.js)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('testConnection should return true and release connection when ping succeeds', async () => {
    mockGetConnection.mockResolvedValueOnce({
      ping: mockPing.mockResolvedValueOnce(),
      release: mockRelease,
    });

    const ok = await testConnection();

    expect(ok).toBe(true);
    expect(mockPing).toHaveBeenCalledTimes(1);
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  it('testConnection should return false when MySQL is unreachable', async () => {
    const consoleSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockGetConnection.mockRejectedValueOnce(new Error('ECONNREFUSED'));

    const ok = await testConnection();

    expect(ok).toBe(false);
    consoleSpy.mockRestore();
  });

  it('closePool should drain the MySQL connection pool via pool.end()', async () => {
    mockEnd.mockResolvedValueOnce();

    await closePool();

    expect(mockEnd).toHaveBeenCalledTimes(1);
  });
});
