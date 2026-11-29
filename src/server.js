import app from './app.js';
import { env } from './config/env.js';

const server = app.listen(env.port, () => {
  console.log(`===============================================`);
  console.log(` Fleet Trip Management API Server Running!`);
  console.log(` Environment : ${env.nodeEnv}`);
  console.log(` Port        : ${env.port}`);
  console.log(` Health URL  : http://localhost:${env.port}/health`);
  console.log(`===============================================`);
});

// Graceful Shutdown Handling
const shutdown = (signal) => {
  console.log(`\nReceived ${signal}. Gracefully shutting down...`);
  server.close(() => {
    console.log('HTTP server closed successfully.');
    process.exit(0);
  });
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
