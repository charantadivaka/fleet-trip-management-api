import { jest, describe, it, expect, beforeEach } from '@jest/globals';
import request from 'supertest';
import jwt from 'jsonwebtoken';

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
  testConnection: jest.fn().mockResolvedValue(true),
  closePool: jest.fn().mockResolvedValue(),
  pool: {},
}));

const { default: app } = await import('../../src/app.js');
const { env } = await import('../../src/config/env.js');

const adminToken = jwt.sign(
  { id: 'usr-admin-001', email: 'admin@fleet.com', role: 'ADMIN' },
  env.jwt.secret,
  { expiresIn: '1h' }
);

const dispatcherToken = jwt.sign(
  { id: 'usr-disp-001', email: 'disp@fleet.com', role: 'DISPATCHER' },
  env.jwt.secret,
  { expiresIn: '1h' }
);

describe('Fleet Trip Management API — Supertest Integration Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Health & 404 Handling', () => {
    it('GET /health should return 200 OK', async () => {
      const res = await request(app).get('/health');

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('OK');
      expect(res.body.service).toBe('Fleet Trip Management API');
    });

    it('GET /api/non-existent should return 404 NOT_FOUND', async () => {
      const res = await request(app).get('/api/non-existent');

      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Resource not found: Cannot GET /api/non-existent',
        },
      });
    });
  });

  describe('Authentication & RBAC Enforcement', () => {
    it('POST /api/auth/register should reject ADMIN self-registration with 400', async () => {
      const res = await request(app).post('/api/auth/register').send({
        email: 'evil@fleet.com',
        password: 'password123',
        role: 'ADMIN',
      });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('POST /api/auth/register should register public users as DISPATCHER', async () => {
      mockQuery.mockResolvedValueOnce([[]]); // email check
      mockQuery.mockResolvedValueOnce([{ affectedRows: 1 }]); // insert

      const res = await request(app).post('/api/auth/register').send({
        email: 'dispatcher@fleet.com',
        password: 'password123',
      });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.role).toBe('DISPATCHER');
      expect(res.body.data.token).toBeDefined();
    });

    it.each([
      ['GET', '/api/drivers'],
      ['GET', '/api/vehicles'],
      ['GET', '/api/trips'],
      ['GET', '/api/trips/summary'],
      ['POST', '/api/trips'],
    ])('%s %s without Bearer token should return 401 UNAUTHORIZED', async (method, path) => {
      const res = await request(app)[method.toLowerCase()](path);

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('UNAUTHORIZED');
    });

    it.each([
      '/api/drivers/drv-001',
      '/api/vehicles/veh-001',
      '/api/trips/trp-001',
    ])('DELETE %s as DISPATCHER should return 403 FORBIDDEN', async (path) => {
      const res = await request(app)
        .delete(path)
        .set('Authorization', `Bearer ${dispatcherToken}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });

    it('DELETE /api/trips/:id as ADMIN should succeed with 200 OK', async () => {
      mockQuery.mockResolvedValueOnce([
        [
          {
            id: 'trp-001',
            vehicleId: 'veh-001',
            driverId: 'drv-001',
            startTime: '2026-11-01 08:30:00',
            endTime: '2026-11-01 09:45:00',
            distance: '35.50',
            fare: '120.50',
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
      mockQuery.mockResolvedValueOnce([{ affectedRows: 1 }]);

      const res = await request(app)
        .delete('/api/trips/trp-001')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('Validation, Routing & Error Translation', () => {
    it('POST /api/trips should return 400 VALIDATION_ERROR on invalid body', async () => {
      const res = await request(app)
        .post('/api/trips')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({
          vehicleId: 'veh-001',
          startTime: 'not-a-date',
          extraUnexpectedField: true,
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(Array.isArray(res.body.error.details)).toBe(true);
      expect(res.body.error.details.length).toBeGreaterThanOrEqual(2);
    });

    it('GET /api/trips/summary should hit summary route (not /:id) and pass date-only endDate', async () => {
      mockQuery.mockResolvedValueOnce([
        [{ totalTrips: 2, totalDistance: '77.50', totalFare: '280.50', averageFare: '140.25' }],
      ]);
      mockQuery.mockResolvedValueOnce([[]]);

      const res = await request(app)
        .get('/api/trips/summary?startDate=2026-11-01&endDate=2026-11-30')
        .set('Authorization', `Bearer ${dispatcherToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.totalTrips).toBe(2);
      expect(mockQuery.mock.calls[0][1]).toEqual(['2026-11-01 00:00:00', '2026-12-01 00:00:00']);
    });

    it('POST /api/trips should return 409 CONFLICT when vehicle already has an ACTIVE trip', async () => {
      mockExecute.mockResolvedValueOnce([[{ id: 'veh-001', model: 'Model 3', make: 'Tesla', status: 'ASSIGNED' }]]);
      mockExecute.mockResolvedValueOnce([[{ id: 'drv-002', name: 'Sarah Connor', status: 'ACTIVE' }]]);
      mockExecute.mockResolvedValueOnce([[{ id: 'trp-010', start_time: new Date() }]]);

      const res = await request(app)
        .post('/api/trips')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({
          vehicleId: 'veh-001',
          driverId: 'drv-002',
          startTime: '2026-11-30T10:00:00.000Z',
          status: 'ACTIVE',
        });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('CONFLICT');
      expect(mockRollback).toHaveBeenCalled();
    });

    it('POST /api/drivers should translate MySQL ER_DUP_ENTRY to 409 DUPLICATE_ENTRY', async () => {
      mockQuery.mockResolvedValueOnce([[]]); // pre-check returns empty (simulating race)
      const dupErr = new Error("Duplicate entry 'alex@fleet.com' for key 'drivers.email'");
      dupErr.code = 'ER_DUP_ENTRY';
      mockQuery.mockRejectedValueOnce(dupErr);

      const res = await request(app)
        .post('/api/drivers')
        .set('Authorization', `Bearer ${dispatcherToken}`)
        .send({
          name: 'Alex Johnson',
          email: 'alex@fleet.com',
          phone: '+1-555-0101',
          licenseNumber: 'DL-CA-10001',
        });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.error.code).toBe('DUPLICATE_ENTRY');
    });
  });
});
