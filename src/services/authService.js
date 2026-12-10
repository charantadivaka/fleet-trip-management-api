import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { UserRepository } from '../repositories/userRepository.js';
import { env } from '../config/env.js';
import { ConflictError, UnauthorizedError } from '../utils/errors.js';

export class AuthService {
  /**
   * Builds the authenticated user payload and signed JWT.
   */
  static _buildAuthResponse({ id, email, role }) {
    const token = jwt.sign(
      { id, email, role },
      env.jwt.secret,
      { expiresIn: env.jwt.expiresIn }
    );

    return {
      user: { id, email, role },
      token,
    };
  }

  /**
   * Registers a new user account (always assigned DISPATCHER role)
   */
  static async register({ email, password }) {
    const role = 'DISPATCHER';

    // 1. Check if user with this email already exists
    const existing = await UserRepository.findByEmail(email);
    if (existing) {
      throw new ConflictError(`User with email '${email}' already exists`);
    }

    // 2. Hash password and generate UUID
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);
    const userId = crypto.randomUUID();

    // 3. Insert user record
    await UserRepository.create({ id: userId, email, passwordHash, role });

    // 4. Generate JWT
    return this._buildAuthResponse({ id: userId, email, role });
  }

  /**
   * Authenticates user credentials and generates a JWT
   */
  static async login({ email, password }) {
    // 1. Fetch user by email
    const user = await UserRepository.findByEmail(email);
    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    // 2. Verify password
    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedError('Invalid email or password');
    }

    // 3. Generate JWT
    return this._buildAuthResponse({ id: user.id, email: user.email, role: user.role });
  }
}
