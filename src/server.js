import app from './app.js';
import { env } from './config/env.js';
import { testConnection, closePool } from './config/db.js';

let server;
let isShuttingDown = false;

const startServer = async () => {
  const isDbConnected = await testConnection();
  if (!isDbConnected) {
    console.error('Startup aborted: unable to establish initial MySQL connection.');
    process.exit(1);
  }

  server = app.listen(env.port, () => {
    console.log(`===============================================`);
    console.log(` Fleet Trip Management API Server Running!`);
    console.log(` Environment : ${env.nodeEnv}`);
    console.log(` Port        : ${env.port}`);
    console.log(` Health URL  : http://localhost:${env.port}/health`);
    console.log(`===============================================`);
  });
};

// Graceful Shutdown Handling
const shutdown = async (signal) => {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`\nReceived ${signal}. Gracefully shutting down...`);

  const forceExitTimer = setTimeout(() => {
    console.error('Graceful shutdown timed out. Forcing exit.');
    process.exit(1);
  }, 10000);
  forceExitTimer.unref();

  try {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      console.log('HTTP server closed successfully.');
    }

    await closePool();
    console.log('MySQL connection pool closed successfully.');
    clearTimeout(forceExitTimer);
    process.exit(0);
  } catch (error) {
    console.error('Error during graceful shutdown:', error);
    clearTimeout(forceExitTimer);
    process.exit(1);
  }
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startServer();
