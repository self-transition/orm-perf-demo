import "dotenv/config";
import { pgPool } from "./db";
import { drizzle } from "drizzle-orm/node-postgres";
import { pgTable, serial, varchar, timestamp } from "drizzle-orm/pg-core";
import { eq, sql as drizzleSql } from "drizzle-orm";
import { Kysely, PostgresDialect, sql, Generated } from "kysely";
import type { Pool } from "pg";
import { PrismaClient } from "@prisma/client";

const ITERATIONS = Number(process.env.BENCH_ITERATIONS ?? 5000);
const CONCURRENCY = Number(process.env.BENCH_CONCURRENCY ?? 1);

// Drizzle setup
const drizzleUsers = pgTable("perf_demo_drizzle_users_bench", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  email: varchar("email", { length: 255 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: false }).defaultNow()
});

const drizzleDb = drizzle(pgPool);

async function prepareDrizzle() {
  await drizzleDb.execute(
    drizzleSql`
      CREATE TABLE IF NOT EXISTS perf_demo_drizzle_users_bench (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT NOW()
      );
    `
  );
}

async function benchDrizzle() {
  await prepareDrizzle();
  const start = process.hrtime.bigint();
  const workerCount = Math.max(1, CONCURRENCY);
  const perWorker = Math.ceil(ITERATIONS / workerCount);

  const workers = Array.from({ length: workerCount }, (_, w) => {
    const startIndex = w * perWorker;
    const endIndex = Math.min(ITERATIONS, startIndex + perWorker);

    return (async () => {
      for (let i = startIndex; i < endIndex; i++) {
        const inserted = await drizzleDb
          .insert(drizzleUsers)
          .values({
            name: "Drizzle",
            email: `drizzle+${i}@example.com`
          })
          .returning();

        const id = inserted[0].id;

        await drizzleDb
          .select()
          .from(drizzleUsers)
          .where(eq(drizzleUsers.id, id));
      }
    })();
  });

  await Promise.all(workers);

  const end = process.hrtime.bigint();
  return Number(end - start) / 1e6;
}

// Kysely setup
interface PerfBenchKyselyUsers {
  id: Generated<number>;
  name: string;
  email: string;
  created_at: Generated<Date>;
}

interface BenchDatabase {
  perf_demo_kysely_users_bench: PerfBenchKyselyUsers;
}

const kyselyDb = new Kysely<BenchDatabase>({
  dialect: new PostgresDialect({
    pool: pgPool as Pool
  })
});

async function prepareKysely() {
  await sql`
    CREATE TABLE IF NOT EXISTS perf_demo_kysely_users_bench (
      id SERIAL PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      email VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `.execute(kyselyDb);
}

async function benchKysely() {
  await prepareKysely();
  const start = process.hrtime.bigint();
  const workerCount = Math.max(1, CONCURRENCY);
  const perWorker = Math.ceil(ITERATIONS / workerCount);

  const workers = Array.from({ length: workerCount }, (_, w) => {
    const startIndex = w * perWorker;
    const endIndex = Math.min(ITERATIONS, startIndex + perWorker);

    return (async () => {
      for (let i = startIndex; i < endIndex; i++) {
        const inserted = await kyselyDb
          .insertInto("perf_demo_kysely_users_bench")
          .values({
            name: "Kysely",
            email: `kysely+${i}@example.com`
          })
          .returningAll()
          .executeTakeFirstOrThrow();

        await kyselyDb
          .selectFrom("perf_demo_kysely_users_bench")
          .selectAll()
          .where("id", "=", inserted.id)
          .executeTakeFirst();
      }
    })();
  });

  await Promise.all(workers);

  const end = process.hrtime.bigint();
  return Number(end - start) / 1e6;
}

// Prisma setup
const prisma = new PrismaClient();

async function preparePrisma() {
  // Schema/migrations should be applied beforehand via `prisma migrate`
  // Here we just ensure the table exists with a lightweight check.
  await prisma.$queryRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "PerfUserBench" (
      "id" SERIAL PRIMARY KEY,
      "name" TEXT NOT NULL,
      "email" TEXT NOT NULL,
      "createdAt" TIMESTAMP DEFAULT NOW()
    );
  `);
}

async function benchPrisma() {
  await preparePrisma();
  const start = process.hrtime.bigint();
  const workerCount = Math.max(1, CONCURRENCY);
  const perWorker = Math.ceil(ITERATIONS / workerCount);

  const workers = Array.from({ length: workerCount }, (_, w) => {
    const startIndex = w * perWorker;
    const endIndex = Math.min(ITERATIONS, startIndex + perWorker);

    return (async () => {
      for (let i = startIndex; i < endIndex; i++) {
        const user = await prisma.$queryRawUnsafe<{ id: number }[]>(
          `INSERT INTO "PerfUserBench" ("name","email") VALUES ($1,$2) RETURNING "id"`,
          "Prisma",
          `prisma+${i}@example.com`
        );

        const id = user[0].id;

        await prisma.$queryRawUnsafe(
          `SELECT * FROM "PerfUserBench" WHERE "id" = $1`,
          id
        );
      }
    })();
  });

  await Promise.all(workers);

  const end = process.hrtime.bigint();
  return Number(end - start) / 1e6;
}

async function main() {
  console.log(
    `Running benchmarks with ITERATIONS=${ITERATIONS}, CONCURRENCY=${CONCURRENCY} ...`
  );

  async function runWithStats(label: string, fn: () => Promise<number>) {
    const startCpu = process.cpuUsage();
    const startMem = process.memoryUsage().heapUsed;
    const ms = await fn();
    const cpu = process.cpuUsage(startCpu);
    const endMem = process.memoryUsage().heapUsed;
    const cpuUserMs = cpu.user / 1000;
    const cpuSysMs = cpu.system / 1000;
    const deltaMemMB = (endMem - startMem) / 1024 / 1024;

    console.log(
      `Resource [${label}]: cpuUser=${cpuUserMs.toFixed(
        2
      )}ms cpuSys=${cpuSysMs.toFixed(2)}ms heapDelta=${deltaMemMB.toFixed(
        2
      )}MB`
    );

    return ms;
  }

  const drizzleMs = await runWithStats("Drizzle-raw", benchDrizzle);
  const kyselyMs = await runWithStats("Kysely-raw", benchKysely);
  const prismaMs = await runWithStats("Prisma-raw", benchPrisma);

  console.log("\nBenchmark results (lower is better, ms):");
  console.log(`Drizzle: ${drizzleMs.toFixed(2)} ms`);
  console.log(`Kysely : ${kyselyMs.toFixed(2)} ms`);
  console.log(`Prisma : ${prismaMs.toFixed(2)} ms`);
}

main()
  .catch((err) => {
    console.error("Benchmark error:", err);
  })
  .finally(async () => {
    await kyselyDb.destroy();
    await prisma.$disconnect();
  });
