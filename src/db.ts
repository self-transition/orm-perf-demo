import { Pool } from "pg";

const connectionString =
  process.env.DATABASE_URL ??
  "postgresql://prisma:prisma@localhost:5432/orm_perf_demo";

export const pgPool = new Pool({
  connectionString,
  max: 20
});

