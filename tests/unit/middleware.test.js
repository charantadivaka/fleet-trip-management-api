import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import jwt from 'jsonwebtoken';
import Joi from 'joi';
import { authenticate, requireRole } from '../../src/middlewares/authMiddleware.js';
import { validate } from '../../src/middlewares/validate.js';
import { errorHandler } from '../../src/middlewares/errorHandler.js';
import { tripQuerySchema } from '../../src/validations/tripValidation.js';
import { registerSchema } from '../../src/validations/authValidation.js';
import { env } from '../../src/config/env.js';
import { AppError, ForbiddenError, UnauthorizedError, ValidationError } from '../../src/utils/errors.js';

describe('Middlewares & Error Framework — Unit Tests', () => {
  describe('authMiddleware (JWT Verification)', () => {
    it('should reject request without Authorization header', () => {
      const req = { headers: {} };
      const res = {};
      const next = jest.fn();

      authenticate(req, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(UnauthorizedError));
      expect(next.mock.calls[0][0].statusCode).toBe(401);
    });

    it('should reject request with malformed Authorization header', () => {
      const req = { headers: { authorization: 'Basic 12345' } };
      const res = {};
      const next = jest.fn();

      authenticate(req, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(UnauthorizedError));
    });

    it('should accept valid JWT and attach user payload to req.user', () => {
      const token = jwt.sign({ id: 'u1', email: 'admin@fleet.com', role: 'ADMIN' }, env.jwt.secret);
      const req = { headers: { authorization: `Bearer ${token}` } };
      const res = {};
      const next = jest.fn();

      authenticate(req, res, next);

      expect(next).toHaveBeenCalledWith();
      expect(req.user).toBeDefined();
      expect(req.user.email).toBe('admin@fleet.com');
      expect(req.user.role).toBe('ADMIN');
    });

    it('should reject expired JWT token', () => {
      const expiredToken = jwt.sign(
        { id: 'u1' },
        env.jwt.secret,
        { expiresIn: '-1s' } // already expired
      );
      const req = { headers: { authorization: `Bearer ${expiredToken}` } };
      const res = {};
      const next = jest.fn();

      authenticate(req, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(UnauthorizedError));
      expect(next.mock.calls[0][0].message).toMatch(/expired/i);
    });
  });

  describe('requireRole (Role-Based Access Control)', () => {
    it('should reject request when req.user is missing', () => {
      const req = {};
      const next = jest.fn();

      requireRole('ADMIN')(req, {}, next);

      expect(next).toHaveBeenCalledWith(expect.any(ForbiddenError));
      expect(next.mock.calls[0][0].statusCode).toBe(403);
    });

    it('should reject DISPATCHER on ADMIN-only routes', () => {
      const req = { user: { id: 'u2', role: 'DISPATCHER' } };
      const next = jest.fn();

      requireRole('ADMIN')(req, {}, next);

      expect(next).toHaveBeenCalledWith(expect.any(ForbiddenError));
    });

    it('should allow any listed role in multi-role check', () => {
      const req = { user: { id: 'u2', role: 'DISPATCHER' } };
      const next = jest.fn();

      requireRole('ADMIN', 'DISPATCHER')(req, {}, next);

      expect(next).toHaveBeenCalledWith();
    });
  });

  describe('validate (Joi Request Validation Middleware)', () => {
    const testSchema = {
      body: Joi.object({
        email: Joi.string().email().required(),
        fare: Joi.number().min(10).required(),
      }),
    };

    it('should call next with ValidationError when required fields are missing', () => {
      const req = { body: { fare: 5 } };
      const res = {};
      const next = jest.fn();

      validate(testSchema)(req, res, next);

      expect(next).toHaveBeenCalledWith(expect.any(ValidationError));
      const error = next.mock.calls[0][0];
      expect(error.statusCode).toBe(400);
      expect(error.details).toHaveLength(2); // email missing and fare < 10
    });

    it('should sanitize body and pass when payload is valid', () => {
      const req = { body: { email: 'test@domain.com', fare: 25, maliciousExtraField: 'drop_me' } };
      const res = {};
      const next = jest.fn();

      validate(testSchema)(req, res, next);

      expect(next).toHaveBeenCalledWith();
      expect(req.body.email).toBe('test@domain.com');
      expect(req.body.fare).toBe(25);
      expect(req.body.maliciousExtraField).toBeUndefined(); // stripped unknown
    });

    it('should keep date-only query strings intact in tripQuerySchema and reject invalid ISO dates', () => {
      const validReq = { query: { startDate: '2026-11-01', endDate: '2026-11-30' } };
      const validNext = jest.fn();

      validate(tripQuerySchema)(validReq, {}, validNext);

      expect(validNext).toHaveBeenCalledWith();
      expect(validReq.query.endDate).toBe('2026-11-30');

      const invalidReq = { query: { endDate: 'not-a-date' } };
      const invalidNext = jest.fn();

      validate(tripQuerySchema)(invalidReq, {}, invalidNext);

      expect(invalidNext).toHaveBeenCalledWith(expect.any(ValidationError));
    });

    it('should default public registration role to DISPATCHER and reject ADMIN self-assignment', () => {
      const validReq = { body: { email: 'disp@fleet.com', password: 'password123' } };
      const validNext = jest.fn();

      validate(registerSchema)(validReq, {}, validNext);

      expect(validNext).toHaveBeenCalledWith();
      expect(validReq.body.role).toBe('DISPATCHER');

      const adminReq = { body: { email: 'evil@fleet.com', password: 'password123', role: 'ADMIN' } };
      const adminNext = jest.fn();

      validate(registerSchema)(adminReq, {}, adminNext);

      expect(adminNext).toHaveBeenCalledWith(expect.any(ValidationError));
    });
  });

  describe('errorHandler (Global Error Handling)', () => {
    it('should format AppError into structured JSON response with correct status code', () => {
      const err = new AppError('Conflict on vehicle', 409, 'ACTIVE_TRIP_CONFLICT');
      const req = { method: 'POST', originalUrl: '/api/trips' };
      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };
      const next = jest.fn();

      errorHandler(err, req, res, next);

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        error: {
          code: 'ACTIVE_TRIP_CONFLICT',
          message: 'Conflict on vehicle',
        },
      });
    });

    it('should translate MySQL ER_DUP_ENTRY into 409 DUPLICATE_ENTRY', () => {
      const dbErr = new Error("Duplicate entry '7XYZ101' for key 'vehicles.plate_number'");
      dbErr.code = 'ER_DUP_ENTRY';

      const req = { method: 'POST', originalUrl: '/api/vehicles' };
      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };
      const next = jest.fn();

      errorHandler(dbErr, req, res, next);

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          success: false,
          error: expect.objectContaining({
            code: 'DUPLICATE_ENTRY',
          }),
        })
      );
    });
  });
});
