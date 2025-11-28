import "dotenv/config";
import { pgPool } from "./db";
import { Kysely, PostgresDialect, sql, Generated } from "kysely";
import type { Pool } from "pg";

interface PerfDemoKyselyUsersTable {
  id: Generated<number>;
  name: string;
  email: string;
  created_at: Generated<Date>;
}

interface Database {
  perf_demo_kysely_users: PerfDemoKyselyUsersTable;
}

const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: pgPool as Pool
  })
});

async function ensureTable() {
  await sql`
    CREATE TABLE IF NOT EXISTS perf_demo_kysely_users (
      id SERIAL PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      email VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `.execute(db);
}

async function runKyselyDemo() {
  await ensureTable();

  const inserted = await db
    .insertInto("perf_demo_kysely_users")
    .values({
      name: "Bob",
      email: `bob+${Date.now()}@example.com`
    })
    .returningAll()
    .executeTakeFirstOrThrow();

  const selected = await db
    .selectFrom("perf_demo_kysely_users")
    .selectAll()
    .where("id", "=", inserted.id)
    .executeTakeFirst();

  console.log("Kysely demo result:", selected);
}

runKyselyDemo()
  .catch((err) => {
    console.error("Kysely demo error:", err);
  })
  .finally(async () => {
    await db.destroy();
    await pgPool.end();
  });
