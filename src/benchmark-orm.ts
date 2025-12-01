import "dotenv/config";
import { pgPool } from "./db";
import { drizzle } from "drizzle-orm/node-postgres";
import {
  pgTable,
  serial,
  varchar,
  timestamp,
  integer,
  text
} from "drizzle-orm/pg-core";
import { eq, sql as drizzleSql } from "drizzle-orm";
import { Kysely, PostgresDialect, sql, Generated } from "kysely";
import type { Pool } from "pg";
import { PrismaClient } from "@prisma/client";

const ITERATIONS = Number(process.env.BENCH_ITERATIONS ?? 5000);
const CONCURRENCY = Number(process.env.BENCH_CONCURRENCY ?? 1);

// Predefined scale for the large-table join scenario (number of users, posts per user)
const SEED_USERS = 200;
const SEED_POSTS_PER_USER = 50;

// Drizzle ORM-level benchmark
const drizzleUsersOrm = pgTable("perf_demo_drizzle_users_orm", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  email: varchar("email", { length: 255 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: false }).defaultNow()
});

const drizzleUsersJoin = pgTable("perf_demo_drizzle_users_orm_join", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  email: varchar("email", { length: 255 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: false }).defaultNow()
});

const drizzlePostsJoin = pgTable("perf_demo_drizzle_posts_orm_join", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: false }).defaultNow()
});

const drizzleDbOrm = drizzle(pgPool);

async function prepareDrizzleOrm() {
  await drizzleDbOrm.execute(
    drizzleSql`
      CREATE TABLE IF NOT EXISTS perf_demo_drizzle_users_orm (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT NOW()
      );
    `
  );
}

async function prepareDrizzleOrmJoin() {
  await drizzleDbOrm.execute(
    drizzleSql`
      CREATE TABLE IF NOT EXISTS perf_demo_drizzle_users_orm_join (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT NOW()
      );
    `
  );

  await drizzleDbOrm.execute(
    drizzleSql`
      CREATE TABLE IF NOT EXISTS perf_demo_drizzle_posts_orm_join (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL,
        title VARCHAR(255) NOT NULL,
        content TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT NOW()
      );
    `
  );
}

async function seedDrizzleJoinData() {
  // Skip seeding if data already exists
  const countResult = (await drizzleDbOrm.execute(
    drizzleSql`SELECT COUNT(*)::int AS count FROM perf_demo_drizzle_posts_orm_join`
  )) as any;

  const count =
    typeof countResult?.rows?.[0]?.count === "number"
      ? countResult.rows[0].count
      : Number(countResult?.rows?.[0]?.count ?? 0);

  if (count > 0) {
    return;
  }

  for (let u = 0; u < SEED_USERS; u++) {
    const insertedUsers = await drizzleDbOrm
      .insert(drizzleUsersJoin)
      .values({
        name: `DrizzleJoinUser${u}`,
        email: `drizzle-join-user-${u}@example.com`
      })
      .returning({ id: drizzleUsersJoin.id });

    const userId = insertedUsers[0].id;

    const posts = [];
    for (let p = 0; p < SEED_POSTS_PER_USER; p++) {
      posts.push({
        userId,
        title: `Drizzle post ${u}-${p}`,
        content: "Drizzle join benchmark content"
      });
    }

    await drizzleDbOrm.insert(drizzlePostsJoin).values(posts);
  }
}

async function benchDrizzleOrm() {
  await prepareDrizzleOrm();
  const start = process.hrtime.bigint();
  const workerCount = Math.max(1, CONCURRENCY);
  const perWorker = Math.ceil(ITERATIONS / workerCount);

  const workers = Array.from({ length: workerCount }, (_, w) => {
    const startIndex = w * perWorker;
    const endIndex = Math.min(ITERATIONS, startIndex + perWorker);

    return (async () => {
      for (let i = startIndex; i < endIndex; i++) {
        const inserted = await drizzleDbOrm
          .insert(drizzleUsersOrm)
          .values({
            name: "DrizzleOrm",
            email: `drizzle-orm+${i}@example.com`
          })
          .returning();

        const id = inserted[0].id;

        await drizzleDbOrm
          .select()
          .from(drizzleUsersOrm)
          .where(eq(drizzleUsersOrm.id, id));
      }
    })();
  });

  await Promise.all(workers);

  const end = process.hrtime.bigint();
  return Number(end - start) / 1e6;
}

async function benchDrizzleOrmJoin() {
  await prepareDrizzleOrmJoin();
  await seedDrizzleJoinData();

  const start = process.hrtime.bigint();
  const workerCount = Math.max(1, CONCURRENCY);
  const perWorker = Math.ceil(ITERATIONS / workerCount);

  const workers = Array.from({ length: workerCount }, (_, w) => {
    const startIndex = w * perWorker;
    const endIndex = Math.min(ITERATIONS, startIndex + perWorker);

    return (async () => {
      for (let i = startIndex; i < endIndex; i++) {
        const userId = (i % SEED_USERS) + 1;

        await drizzleDbOrm
          .select({
            userId: drizzleUsersJoin.id,
            postId: drizzlePostsJoin.id,
            title: drizzlePostsJoin.title
          })
          .from(drizzleUsersJoin)
          .innerJoin(
            drizzlePostsJoin,
            eq(drizzlePostsJoin.userId, drizzleUsersJoin.id)
          )
          .where(eq(drizzleUsersJoin.id, userId))
          .limit(SEED_POSTS_PER_USER);
      }
    })();
  });

  await Promise.all(workers);

  const end = process.hrtime.bigint();
  return Number(end - start) / 1e6;
}

// Kysely ORM-level benchmark
interface PerfBenchKyselyUsersOrm {
  id: Generated<number>;
  name: string;
  email: string;
  created_at: Generated<Date>;
}

interface PerfBenchKyselyPostsOrm {
  id: Generated<number>;
  user_id: number;
  title: string;
  content: string;
  created_at: Generated<Date>;
}

interface BenchDatabaseOrm {
  perf_demo_kysely_users_orm: PerfBenchKyselyUsersOrm;
  perf_demo_kysely_posts_orm: PerfBenchKyselyPostsOrm;
}

const kyselyDbOrm = new Kysely<BenchDatabaseOrm>({
  dialect: new PostgresDialect({
    pool: pgPool as Pool
  })
});

async function prepareKyselyOrm() {
  await sql`
    CREATE TABLE IF NOT EXISTS perf_demo_kysely_users_orm (
      id SERIAL PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      email VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `.execute(kyselyDbOrm);
}

async function prepareKyselyOrmJoin() {
  await sql`
    CREATE TABLE IF NOT EXISTS perf_demo_kysely_users_orm (
      id SERIAL PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      email VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `.execute(kyselyDbOrm);

  await sql`
    CREATE TABLE IF NOT EXISTS perf_demo_kysely_posts_orm (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL,
      title VARCHAR(255) NOT NULL,
      content TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `.execute(kyselyDbOrm);
}

async function seedKyselyJoinData() {
  const existing = await kyselyDbOrm
    .selectFrom("perf_demo_kysely_posts_orm")
    .select(({ fn }) => fn.countAll().as("count"))
    .executeTakeFirst();

  const count = Number((existing as any)?.count ?? 0);
  if (count > 0) return;

  for (let u = 0; u < SEED_USERS; u++) {
    const insertedUser = await kyselyDbOrm
      .insertInto("perf_demo_kysely_users_orm")
      .values({
        name: `KyselyJoinUser${u}`,
        email: `kysely-join-user-${u}@example.com`
      })
      .returning(["id"])
      .executeTakeFirstOrThrow();

    const posts: any[] = [];
    for (let p = 0; p < SEED_POSTS_PER_USER; p++) {
      posts.push({
        id: 0,
        user_id: insertedUser.id,
        title: `Kysely post ${u}-${p}`,
        content: "Kysely join benchmark content",
        created_at: new Date()
      });
    }

    await kyselyDbOrm
      .insertInto("perf_demo_kysely_posts_orm")
      .values(
        posts.map((p) => ({
          user_id: p.user_id,
          title: p.title,
          content: p.content,
          created_at: p.created_at
        }))
      )
      .execute();
  }
}

async function benchKyselyOrm() {
  await prepareKyselyOrm();
  const start = process.hrtime.bigint();
  const workerCount = Math.max(1, CONCURRENCY);
  const perWorker = Math.ceil(ITERATIONS / workerCount);

  const workers = Array.from({ length: workerCount }, (_, w) => {
    const startIndex = w * perWorker;
    const endIndex = Math.min(ITERATIONS, startIndex + perWorker);

    return (async () => {
      for (let i = startIndex; i < endIndex; i++) {
        const inserted = await kyselyDbOrm
          .insertInto("perf_demo_kysely_users_orm")
          .values({
            name: "KyselyOrm",
            email: `kysely-orm+${i}@example.com`
          })
          .returningAll()
          .executeTakeFirstOrThrow();

        await kyselyDbOrm
          .selectFrom("perf_demo_kysely_users_orm")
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

async function benchKyselyOrmJoin() {
  await prepareKyselyOrmJoin();
  await seedKyselyJoinData();

  const start = process.hrtime.bigint();
  const workerCount = Math.max(1, CONCURRENCY);
  const perWorker = Math.ceil(ITERATIONS / workerCount);

  const workers = Array.from({ length: workerCount }, (_, w) => {
    const startIndex = w * perWorker;
    const endIndex = Math.min(ITERATIONS, startIndex + perWorker);

    return (async () => {
      for (let i = startIndex; i < endIndex; i++) {
        const userId = (i % SEED_USERS) + 1;

        await kyselyDbOrm
          .selectFrom("perf_demo_kysely_users_orm")
          .innerJoin(
            "perf_demo_kysely_posts_orm",
            "perf_demo_kysely_posts_orm.user_id",
            "perf_demo_kysely_users_orm.id"
          )
          .select([
            "perf_demo_kysely_users_orm.id",
            "perf_demo_kysely_posts_orm.id",
            "perf_demo_kysely_posts_orm.title"
          ])
          .where("perf_demo_kysely_users_orm.id", "=", userId)
          .limit(SEED_POSTS_PER_USER)
          .execute();
      }
    })();
  });

  await Promise.all(workers);

  const end = process.hrtime.bigint();
  return Number(end - start) / 1e6;
}

// Prisma ORM-level benchmark
const prismaOrm = new PrismaClient();

async function preparePrismaOrm() {
  // Use Prisma Client models PerfUser / PerfPost
  // Ensure underlying tables exist and match the schema.prisma definition.
  await prismaOrm.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "PerfUser" (
      "id" SERIAL PRIMARY KEY,
      "name" TEXT NOT NULL,
      "email" TEXT NOT NULL UNIQUE,
      "createdAt" TIMESTAMP DEFAULT NOW()
    );
  `);

  await prismaOrm.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "PerfPost" (
      "id" SERIAL PRIMARY KEY,
      "title" TEXT NOT NULL,
      "content" TEXT NOT NULL,
      "createdAt" TIMESTAMP DEFAULT NOW(),
      "userId" INTEGER NOT NULL,
      CONSTRAINT "PerfPost_userId_fkey" FOREIGN KEY ("userId") REFERENCES "PerfUser"("id") ON DELETE CASCADE
    );
  `);
}

async function seedPrismaJoinData() {
  const postCount = await prismaOrm.perfPost.count();
  if (postCount > 0) return;

  for (let u = 0; u < SEED_USERS; u++) {
    await prismaOrm.perfUser.create({
      data: {
        name: `PrismaJoinUser${u}`,
        email: `prisma-join-user-${u}@example.com`,
        posts: {
          create: Array.from({ length: SEED_POSTS_PER_USER }).map((_, p) => ({
            title: `Prisma post ${u}-${p}`,
            content: "Prisma join benchmark content"
          }))
        }
      }
    });
  }
}

async function benchPrismaOrm() {
  await preparePrismaOrm();
  const start = process.hrtime.bigint();
  const workerCount = Math.max(1, CONCURRENCY);
  const perWorker = Math.ceil(ITERATIONS / workerCount);

  const workers = Array.from({ length: workerCount }, (_, w) => {
    const startIndex = w * perWorker;
    const endIndex = Math.min(ITERATIONS, startIndex + perWorker);

    return (async () => {
      for (let i = startIndex; i < endIndex; i++) {
        const user = await prismaOrm.perfUser.create({
          data: {
            name: "PrismaOrm",
            email: `prisma-orm+${Date.now()}-${w}-${i}@example.com`
          }
        });

        await prismaOrm.perfUser.findUnique({
          where: { id: user.id }
        });
      }
    })();
  });

  await Promise.all(workers);

  const end = process.hrtime.bigint();
  return Number(end - start) / 1e6;
}

async function benchPrismaOrmJoin() {
  await preparePrismaOrm();
  await seedPrismaJoinData();

  const start = process.hrtime.bigint();
  const workerCount = Math.max(1, CONCURRENCY);
  const perWorker = Math.ceil(ITERATIONS / workerCount);

  const workers = Array.from({ length: workerCount }, (_, w) => {
    const startIndex = w * perWorker;
    const endIndex = Math.min(ITERATIONS, startIndex + perWorker);

    return (async () => {
      for (let i = startIndex; i < endIndex; i++) {
        const userId = (i % SEED_USERS) + 1;

        await prismaOrm.perfUser.findUnique({
          where: { id: userId },
          include: { posts: true }
        });
      }
    })();
  });

  await Promise.all(workers);

  const end = process.hrtime.bigint();
  return Number(end - start) / 1e6;
}

async function main() {
  console.log(
    `Running ORM-level benchmarks with ITERATIONS=${ITERATIONS}, CONCURRENCY=${CONCURRENCY} ...`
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

  const drizzleMs = await runWithStats("Drizzle-orm-crud", benchDrizzleOrm);
  const kyselyMs = await runWithStats("Kysely-orm-crud", benchKyselyOrm);
  const prismaMs = await runWithStats("Prisma-orm-crud", benchPrismaOrm);

  console.log("\nORM-level benchmark results (single-table CRUD, lower is better, ms):");
  console.log(`Drizzle ORM: ${drizzleMs.toFixed(2)} ms`);
  console.log(`Kysely ORM : ${kyselyMs.toFixed(2)} ms`);
  console.log(`Prisma ORM : ${prismaMs.toFixed(2)} ms`);

  const drizzleJoinMs = await runWithStats(
    "Drizzle-orm-join",
    benchDrizzleOrmJoin
  );
  const kyselyJoinMs = await runWithStats(
    "Kysely-orm-join",
    benchKyselyOrmJoin
  );
  const prismaJoinMs = await runWithStats(
    "Prisma-orm-join",
    benchPrismaOrmJoin
  );

  console.log(
    "\nORM-level benchmark results (large-table join, lower is better, ms):"
  );
  console.log(`Drizzle ORM join: ${drizzleJoinMs.toFixed(2)} ms`);
  console.log(`Kysely ORM join : ${kyselyJoinMs.toFixed(2)} ms`);
  console.log(`Prisma ORM join : ${prismaJoinMs.toFixed(2)} ms`);
}

main()
  .catch((err) => {
    console.error("ORM benchmark error:", err);
  })
  .finally(async () => {
    await kyselyDbOrm.destroy();
    await prismaOrm.$disconnect();
  });
