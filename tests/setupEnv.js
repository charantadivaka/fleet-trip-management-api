// Provide deterministic test-only environment defaults when running Jest
// (e.g., in CI environments where no .env file is present).
process.env.NODE_ENV ??= 'test';
process.env.DB_HOST ??= 'localhost';
process.env.DB_USER ??= 'test_user';
process.env.DB_NAME ??= 'fleet_management_test';
process.env.JWT_SECRET ??= 'jest-test-only-jwt-secret-key';
