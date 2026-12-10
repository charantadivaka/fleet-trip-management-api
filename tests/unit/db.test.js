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

const { testConnection, closePool, executeQuery, withTransaction } = await import('../../src/config/db.js');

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

  it('executeQuery should use pool.execute when no connection is provided', async () => {
    mockExecute.mockResolvedValueOnce([[{ id: '1' }], []]);

    const result = await executeQuery('SELECT * FROM drivers WHERE id = ?', ['1']);

    expect(mockExecute).toHaveBeenCalledWith('SELECT * FROM drivers WHERE id = ?', ['1']);
    expect(result[0]).toEqual([{ id: '1' }]);
  });

  it('executeQuery should use connection.execute when a transactional connection is provided', async () => {
    const connExecute = jest.fn().mockResolvedValueOnce([[{ id: '2' }], []]);
    const txConn = { execute: connExecute };

    const result = await executeQuery('SELECT * FROM vehicles WHERE id = ?', ['2'], txConn);

    expect(connExecute).toHaveBeenCalledWith('SELECT * FROM vehicles WHERE id = ?', ['2']);
    expect(mockExecute).not.toHaveBeenCalled();
    expect(result[0]).toEqual([{ id: '2' }]);
  });

  it('withTransaction should commit and release connection on success', async () => {
    const txConn = {
      beginTransaction: jest.fn().mockResolvedValueOnce(),
      commit: jest.fn().mockResolvedValueOnce(),
      rollback: jest.fn().mockResolvedValueOnce(),
      release: jest.fn(),
    };
    mockGetConnection.mockResolvedValueOnce(txConn);

    const outcome = await withTransaction(async (conn) => {
      expect(conn).toBe(txConn);
      return 'done';
    });

    expect(outcome).toBe('done');
    expect(txConn.beginTransaction).toHaveBeenCalledTimes(1);
    expect(txConn.commit).toHaveBeenCalledTimes(1);
    expect(txConn.rollback).not.toHaveBeenCalled();
    expect(txConn.release).toHaveBeenCalledTimes(1);
  });

  it('withTransaction should rollback, rethrow, and release connection on failure', async () => {
    const txConn = {
      beginTransaction: jest.fn().mockResolvedValueOnce(),
      commit: jest.fn().mockResolvedValueOnce(),
      rollback: jest.fn().mockResolvedValueOnce(),
      release: jest.fn(),
    };
    mockGetConnection.mockResolvedValueOnce(txConn);

    await expect(
      withTransaction(async () => {
        throw new Error('Conflict detected');
      })
    ).rejects.toThrow('Conflict detected');

    expect(txConn.beginTransaction).toHaveBeenCalledTimes(1);
    expect(txConn.commit).not.toHaveBeenCalled();
    expect(txConn.rollback).toHaveBeenCalledTimes(1);
    expect(txConn.release).toHaveBeenCalledTimes(1);
  });
});
