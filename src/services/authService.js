import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { query } from '../config/db.js';
import { env } from '../config/env.js';
import { ConflictError, UnauthorizedError } from '../utils/errors.js';

export class AuthService {
  /**
   * Registers a new user account (always assigned DISPATCHER role)
   */
  static async register({ email, password }) {
    const role = 'DISPATCHER';

    // 1. Check if user with this email already exists
    const [existing] = await query('SELECT id FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
      throw new ConflictError(`User with email '${email}' already exists`);
    }

    // 2. Hash password and generate UUID
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);
    const userId = crypto.randomUUID();

    // 3. Insert user record
    await query(
      'INSERT INTO users (id, email, password_hash, role) VALUES (?, ?, ?, ?)',
      [userId, email, passwordHash, role]
    );

    // 4. Generate JWT
    const token = jwt.sign(
      { id: userId, email, role },
      env.jwt.secret,
      { expiresIn: env.jwt.expiresIn }
    );

    return {
      user: { id: userId, email, role },
      token,
    };
  }

  /**
   * Authenticates user credentials and generates a JWT
   */
  static async login({ email, password }) {
    // 1. Fetch user by email
    const [rows] = await query('SELECT id, email, password_hash, role FROM users WHERE email = ?', [email]);
    if (rows.length === 0) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const user = rows[0];

    // 2. Verify password
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      throw new UnauthorizedError('Invalid email or password');
    }

    // 3. Generate JWT
    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      env.jwt.secret,
      { expiresIn: env.jwt.expiresIn }
    );

    return {
      user: { id: user.id, email: user.email, role: user.role },
      token,
    };
  }
}
