import mysql from 'mysql2/promise';
import { env } from './env.js';

/**
 * Central MySQL Connection Pool
 * Configured with connection limits, keep-alive, and promise-based interface.
 */
export const pool = mysql.createPool({
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.database,
  waitForConnections: true,
  connectionLimit: env.db.connectionLimit,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
});

/**
 * Helper to execute a query using the connection pool
 * @param {string} sql - SQL query string
 * @param {Array} params - Query parameters (prevents SQL injection)
 * @returns {Promise<[any, any]>} [rows, fields]
 */
export const query = async (sql, params = []) => {
  return pool.execute(sql, params);
};

/**
 * Acquires a single connection from the pool (essential for multi-query transactions)
 * @returns {Promise<mysql.PoolConnection>}
 */
export const getConnection = async () => {
  return pool.getConnection();
};

/**
 * Executes a parameterized SQL statement on either an active transactional
 * connection or the shared connection pool.
 * @param {string} sql - SQL query string
 * @param {Array} params - Query parameters (prevents SQL injection)
 * @param {mysql.PoolConnection | null} connection - Optional transactional connection
 * @returns {Promise<[any, any]>} [rows, fields]
 */
export const executeQuery = async (sql, params = [], connection = null) => {
  if (connection) {
    return connection.execute(sql, params);
  }
  return pool.execute(sql, params);
};

/**
 * Runs a callback inside an ACID MySQL transaction, handling commit,
 * rollback, and connection release automatically.
 * @template T
 * @param {(connection: mysql.PoolConnection) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export const withTransaction = async (fn) => {
  const connection = await pool.getConnection();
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
};

/**
 * Health check helper to test database connectivity
 * @returns {Promise<boolean>}
 */
export const testConnection = async () => {
  try {
    const connection = await pool.getConnection();
    await connection.ping();
    connection.release();
    return true;
  } catch (error) {
    console.error(`[DB Error] Unable to connect to MySQL database '${env.db.database}' at ${env.db.host}:${env.db.port}:`, error.message);
    return false;
  }
};

/**
 * Gracefully drains and closes the MySQL connection pool.
 * @returns {Promise<void>}
 */
export const closePool = async () => {
  await pool.end();
};
