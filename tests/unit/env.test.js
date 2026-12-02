import { describe, it, expect } from '@jest/globals';
import { execFile } from 'child_process';
import { promisify } from 'util';
import os from 'os';
import { loadEnv } from '../../src/config/env.js';

const execFileAsync = promisify(execFile);
const envModuleUrl = new URL('../../src/config/env.js', import.meta.url).href;

describe('Environment Configuration (src/config/env.js)', () => {
  const validSource = {
    DB_HOST: 'db.internal',
    DB_USER: 'fleet_user',
    DB_NAME: 'fleet_prod',
    DB_PASSWORD: 'strong_db_password',
    JWT_SECRET: 'strong_jwt_secret_value',
  };

  it('should load valid configuration with safe non-sensitive defaults', () => {
    const config = loadEnv(validSource);

    expect(config.port).toBe(3000);
    expect(config.nodeEnv).toBe('development');
    expect(config.isTest).toBe(false);
    expect(config.isProduction).toBe(false);
    expect(config.db).toEqual({
      host: 'db.internal',
      port: 3306,
      user: 'fleet_user',
      password: 'strong_db_password',
      database: 'fleet_prod',
      connectionLimit: 10,
    });
    expect(config.jwt).toEqual({
      secret: 'strong_jwt_secret_value',
      expiresIn: '24h',
    });
  });

  it('should support development, test, and production flags accurately', () => {
    expect(loadEnv({ ...validSource, NODE_ENV: 'test' }).isTest).toBe(true);
    expect(loadEnv({ ...validSource, NODE_ENV: 'production' }).isProduction).toBe(true);
  });

  it('should NOT use any hardcoded fallback for DB_PASSWORD when omitted', () => {
    const { DB_PASSWORD, ...withoutDbPassword } = validSource;
    const config = loadEnv(withoutDbPassword);

    expect(config.db.password).toBeUndefined();
    expect(config.db.password).not.toBe('password');
  });

  it.each(['DB_HOST', 'DB_USER', 'DB_NAME', 'JWT_SECRET'])(
    'should fail fast when mandatory variable %s is missing',
    (missingKey) => {
      const incomplete = { ...validSource };
      delete incomplete[missingKey];

      expect(() => loadEnv(incomplete)).toThrow(
        new RegExp(`Missing required environment variable\\(s\\):.*${missingKey}`)
      );
    }
  );

  it('should fail fast when mandatory variables are empty or whitespace-only', () => {
    expect(() =>
      loadEnv({
        ...validSource,
        JWT_SECRET: '   ',
        DB_HOST: '',
      })
    ).toThrow(/Missing required environment variable\(s\): DB_HOST, JWT_SECRET/);
  });

  it('should not expose actual secret values in error messages', () => {
    const partial = {
      DB_HOST: 'localhost',
      DB_USER: 'root',
      DB_PASSWORD: 'super_sensitive_db_password',
      JWT_SECRET: 'super_sensitive_jwt_secret',
      // DB_NAME intentionally omitted
    };

    let caughtError;
    try {
      loadEnv(partial);
    } catch (err) {
      caughtError = err;
    }

    expect(caughtError).toBeDefined();
    expect(caughtError.message).toContain('DB_NAME');
    expect(caughtError.message).not.toContain('super_sensitive_db_password');
    expect(caughtError.message).not.toContain('super_sensitive_jwt_secret');
  });

  it('should fail fast on invalid non-numeric PORT or DB_PORT', () => {
    expect(() => loadEnv({ ...validSource, PORT: 'abc' })).toThrow(/PORT must be a positive integer/);
    expect(() => loadEnv({ ...validSource, DB_PORT: '-5' })).toThrow(/DB_PORT must be a positive integer/);
  });

  it('should fail fast at module import when required env vars are absent and no .env exists', async () => {
    await expect(
      execFileAsync(process.execPath, ['--input-type=module', '-e', `import ${JSON.stringify(envModuleUrl)};`], {
        cwd: os.tmpdir(),
        env: { PATH: process.env.PATH, NODE_ENV: 'production' },
      })
    ).rejects.toMatchObject({
      code: 1,
      stderr: expect.stringMatching(/Missing required environment variable\(s\): DB_HOST, DB_USER, DB_NAME, JWT_SECRET/),
    });
  });
});
