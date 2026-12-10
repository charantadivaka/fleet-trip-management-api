import { executeQuery } from '../config/db.js';

export class UserRepository {
  /**
   * Finds a user record by email address.
   * @param {string} email
   * @param {import('mysql2/promise').PoolConnection | null} connection
   * @returns {Promise<{ id: string, email: string, passwordHash: string, role: string } | null>}
   */
  static async findByEmail(email, connection = null) {
    const [rows] = await executeQuery(
      'SELECT id, email, password_hash AS passwordHash, role FROM users WHERE email = ?',
      [email],
      connection
    );
    return rows[0] || null;
  }

  /**
   * Inserts a new user record.
   * @param {{ id: string, email: string, passwordHash: string, role: string }} user
   * @param {import('mysql2/promise').PoolConnection | null} connection
   * @returns {Promise<void>}
   */
  static async create({ id, email, passwordHash, role }, connection = null) {
    await executeQuery(
      'INSERT INTO users (id, email, password_hash, role) VALUES (?, ?, ?, ?)',
      [id, email, passwordHash, role],
      connection
    );
  }
}
