import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import { env } from '../config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function initDb() {
  console.log(`===============================================`);
  console.log(` Initializing MySQL Database Schema...`);
  console.log(` Host: ${env.db.host}:${env.db.port} | User: ${env.db.user} | DB: ${env.db.database}`);
  console.log(`===============================================`);

  // First connect without database selected to ensure database exists
  let serverConnection;
  try {
    serverConnection = await mysql.createConnection({
      host: env.db.host,
      port: env.db.port,
      user: env.db.user,
      password: env.db.password,
      multipleStatements: true,
    });

    console.log(`[1/3] Ensuring database '${env.db.database}' exists...`);
    await serverConnection.query(
      `CREATE DATABASE IF NOT EXISTS \`${env.db.database}\` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`
    );
    await serverConnection.end();

    // Now connect to the specific database and run schema script
    console.log(`[2/3] Connecting to '${env.db.database}' to create tables and indexes...`);
    const dbConnection = await mysql.createConnection({
      host: env.db.host,
      port: env.db.port,
      user: env.db.user,
      password: env.db.password,
      database: env.db.database,
      multipleStatements: true,
    });

    const initSqlPath = path.resolve(__dirname, '../../sql/init.sql');
    const initSql = fs.readFileSync(initSqlPath, 'utf8');

    console.log(`[3/3] Executing DDL from ${initSqlPath}...`);
    await dbConnection.query(initSql);
    await dbConnection.end();

    console.log(`\n✅ Database '${env.db.database}' initialized successfully!`);
    console.log(`Tables created: users, drivers, vehicles, trips`);
    console.log(`Indexes created: idx_trips_vehicle_status, idx_trips_driver_status, idx_trips_start_time, idx_trips_fare, idx_trips_status_fare`);
    process.exit(0);
  } catch (error) {
    console.error(`\n❌ Database initialization failed:`, error.message);
    if (error.code === 'ECONNREFUSED') {
      console.error(`Tip: Ensure your MySQL server is running on ${env.db.host}:${env.db.port}`);
    } else if (error.code === 'ER_ACCESS_DENIED_ERROR') {
      console.error(`Tip: Verify DB_USER and DB_PASSWORD credentials in your .env file.`);
    }
    process.exit(1);
  }
}

initDb();
