import { Pool } from "pg";
import { createDatabaseConnector } from "@aws-amplifygen3/db-js";

const globalForPg = globalThis;

async function createPool() {
  if (process.env.AMPLIFY_BACKEND_BRANCH_ARN || process.env.AMPLIFY_BACKEND_URL) {
    const connector = createDatabaseConnector();
    return new Pool({
      ...await connector.pgConfig(),
      max: 5,
      idleTimeoutMillis: 30000,
      maxLifetimeSeconds: 3300,
    });
  }
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  return new Pool({
    connectionString,
    ssl:
      process.env.NODE_ENV === "production" ||
      connectionString.includes("amazonaws.com") ||
      connectionString.includes("sslmode=require")
        ? { rejectUnauthorized: false }
        : false,
    max: 10,
    idleTimeoutMillis: 30000,
  });
}

export async function getPool() {
  if (!globalForPg.__pgPool) {
    globalForPg.__pgPool = createPool().catch((error) => {
      delete globalForPg.__pgPool;
      throw error;
    });
  }
  return globalForPg.__pgPool;
}

export async function query(text, params = []) {
  const pool = await getPool();
  return pool.query(text, params);
}
