import dotenv from 'dotenv';

// Load environment variables from .env file when present (never overrides existing env vars)
dotenv.config();

const REQUIRED_ENV_VARS = ['DB_HOST', 'DB_USER', 'DB_NAME', 'JWT_SECRET'];

function parsePositiveInt(rawValue, defaultValue, varName) {
  if (rawValue === undefined || rawValue === '') {
    return defaultValue;
  }

  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Invalid configuration: ${varName} must be a positive integer.`);
  }

  return parsed;
}

/**
 * Validates and builds the application configuration object.
 * Fails fast if any mandatory environment variable is missing or blank.
 *
 * @param {NodeJS.ProcessEnv | Record<string, string | undefined>} source
 */
export function loadEnv(source = process.env) {
  const missingVars = REQUIRED_ENV_VARS.filter((envVar) => {
    const value = source[envVar];
    return typeof value !== 'string' || value.trim() === '';
  });

  if (missingVars.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missingVars.join(', ')}. ` +
        'Configure them in the environment or a .env file before starting the application.'
    );
  }

  const nodeEnv = (source.NODE_ENV && source.NODE_ENV.trim()) || 'development';

  return {
    port: parsePositiveInt(source.PORT, 3000, 'PORT'),
    nodeEnv,
    isTest: nodeEnv === 'test',
    isProduction: nodeEnv === 'production',

    db: {
      host: source.DB_HOST.trim(),
      port: parsePositiveInt(source.DB_PORT, 3306, 'DB_PORT'),
      user: source.DB_USER.trim(),
      password: source.DB_PASSWORD,
      database: source.DB_NAME.trim(),
      connectionLimit: parsePositiveInt(source.DB_CONNECTION_LIMIT, 10, 'DB_CONNECTION_LIMIT'),
    },

    jwt: {
      secret: source.JWT_SECRET,
      expiresIn: (source.JWT_EXPIRES_IN && source.JWT_EXPIRES_IN.trim()) || '24h',
    },
  };
}

export const env = loadEnv();
