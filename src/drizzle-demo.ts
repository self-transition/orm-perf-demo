import "dotenv/config";
import { pgPool } from "./db";
import { drizzle } from "drizzle-orm/node-postgres";
import { pgTable, serial, varchar, timestamp } from "drizzle-orm/pg-core";
import { eq, sql } from "drizzle-orm";

const perfDrizzleUsers = pgTable("perf_demo_drizzle_users", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  email: varchar("email", { length: 255 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: false }).defaultNow()
});

const db = drizzle(pgPool);

async function ensureTable() {
  await db.execute(
    sql`
      CREATE TABLE IF NOT EXISTS perf_demo_drizzle_users (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT NOW()
      );
    `
  );
}

async function runDrizzleDemo() {
  await ensureTable();

  const inserted = await db
    .insert(perfDrizzleUsers)
    .values({ name: "Alice", email: `alice+${Date.now()}@example.com` })
    .returning();

  const user = inserted[0];

  const selected = await db
    .select()
    .from(perfDrizzleUsers)
    .where(eq(perfDrizzleUsers.id, user.id));

  console.log("Drizzle demo result:", selected[0]);
}

runDrizzleDemo()
  .catch((err) => {
    console.error("Drizzle demo error:", err);
  })
  .finally(async () => {
    await pgPool.end();
  });
