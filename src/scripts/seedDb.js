import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import { env } from '../config/env.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function seedDb() {
  console.log(`===============================================`);
  console.log(` Seeding Database with Mock Data...`);
  console.log(` Host: ${env.db.host}:${env.db.port} | Database: ${env.db.database}`);
  console.log(`===============================================`);

  let dbConnection;
  try {
    dbConnection = await mysql.createConnection({
      host: env.db.host,
      port: env.db.port,
      user: env.db.user,
      password: env.db.password,
      database: env.db.database,
      multipleStatements: true,
    });

    const seedSqlPath = path.resolve(__dirname, '../../sql/seed.sql');
    const seedSql = fs.readFileSync(seedSqlPath, 'utf8');

    console.log(`[1/1] Executing seed SQL from ${seedSqlPath}...`);
    await dbConnection.query(seedSql);
    await dbConnection.end();

    console.log(`\n✅ Database '${env.db.database}' seeded successfully!`);
    console.log(`- 1 Admin User (admin@fleet.com / admin123)`);
    console.log(`- 8 Sample Drivers (active & inactive)`);
    console.log(`- 6 Sample Vehicles (assigned, available, maintenance)`);
    console.log(`- 10 Sample Trips (completed, active, cancelled)`);
    process.exit(0);
  } catch (error) {
    console.error(`\n❌ Database seeding failed:`, error.message);
    if (error.code === 'ER_NO_SUCH_TABLE') {
      console.error(`Tip: Tables do not exist yet. Run 'npm run db:init' first.`);
    }
    process.exit(1);
  }
}

seedDb();
