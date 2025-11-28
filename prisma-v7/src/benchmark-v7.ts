import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const ITERATIONS = Number(process.env.BENCH_ITERATIONS ?? 2000);
const CONCURRENCY = Number(process.env.BENCH_CONCURRENCY ?? 1);

const connectionString =
  process.env.DATABASE_URL ??
  "postgresql://prisma:prisma@localhost:5432/orm_perf_demo";

const pool = new Pool({
  connectionString,
  max: 20
});

const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function preparePrismaV7Raw() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "PerfUserBenchV7" (
      "id" SERIAL PRIMARY KEY,
      "name" TEXT NOT NULL,
      "email" TEXT NOT NULL,
      "createdAt" TIMESTAMP DEFAULT NOW()
    );
  `);
}

async function benchPrismaV7Raw() {
  await preparePrismaV7Raw();
  const start = process.hrtime.bigint();
  const workerCount = Math.max(1, CONCURRENCY);
  const perWorker = Math.ceil(ITERATIONS / workerCount);

  const workers = Array.from({ length: workerCount }, (_, w) => {
    const startIndex = w * perWorker;
    const endIndex = Math.min(ITERATIONS, startIndex + perWorker);

    return (async () => {
      for (let i = startIndex; i < endIndex; i++) {
        const user = await prisma.$queryRawUnsafe<{ id: number }[]>(
          `INSERT INTO "PerfUserBenchV7" ("name","email") VALUES ($1,$2) RETURNING "id"`,
          "PrismaV7",
          `prisma7+${w}-${i}@example.com`
        );

        const id = user[0].id;

        await prisma.$queryRawUnsafe(
          `SELECT * FROM "PerfUserBenchV7" WHERE "id" = $1`,
          id
        );
      }
    })();
  });

  await Promise.all(workers);

  const end = process.hrtime.bigint();
  return Number(end - start) / 1e6;
}

async function preparePrismaV7Orm() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "PerfUser" (
      "id" SERIAL PRIMARY KEY,
      "name" TEXT NOT NULL,
      "email" TEXT NOT NULL UNIQUE,
      "createdAt" TIMESTAMP DEFAULT NOW()
    );
  `);

  await prisma.$executeRawUnsafe(`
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

async function seedPrismaV7JoinData() {
  const postCount = await prisma.perfPost.count();
  if (postCount > 0) return;

  const SEED_USERS = 200;
  const SEED_POSTS_PER_USER = 50;

  for (let u = 0; u < SEED_USERS; u++) {
    await prisma.perfUser.create({
      data: {
        name: `Prisma7JoinUser${u}`,
        email: `prisma7-join-user-${u}@example.com`,
        posts: {
          create: Array.from({ length: SEED_POSTS_PER_USER }).map((_, p) => ({
            title: `Prisma7 post ${u}-${p}`,
            content: "Prisma v7 join benchmark content"
          }))
        }
      }
    });
  }
}

async function benchPrismaV7OrmCrud() {
  await preparePrismaV7Orm();
  const start = process.hrtime.bigint();
  const workerCount = Math.max(1, CONCURRENCY);
  const perWorker = Math.ceil(ITERATIONS / workerCount);

  const workers = Array.from({ length: workerCount }, (_, w) => {
    const startIndex = w * perWorker;
    const endIndex = Math.min(ITERATIONS, startIndex + perWorker);

    return (async () => {
      for (let i = startIndex; i < endIndex; i++) {
        const user = await prisma.perfUser.create({
          data: {
            name: "PrismaV7Orm",
            email: `prisma7-orm+${Date.now()}-${w}-${i}@example.com`
          }
        });

        await prisma.perfUser.findUnique({
          where: { id: user.id }
        });
      }
    })();
  });

  await Promise.all(workers);

  const end = process.hrtime.bigint();
  return Number(end - start) / 1e6;
}

async function benchPrismaV7OrmJoin() {
  await preparePrismaV7Orm();
  await seedPrismaV7JoinData();

  const start = process.hrtime.bigint();
  const SEED_USERS = 200;

  const workerCount = Math.max(1, CONCURRENCY);
  const perWorker = Math.ceil(ITERATIONS / workerCount);

  const workers = Array.from({ length: workerCount }, (_, w) => {
    const startIndex = w * perWorker;
    const endIndex = Math.min(ITERATIONS, startIndex + perWorker);

    return (async () => {
      for (let i = startIndex; i < endIndex; i++) {
        const userId = (i % SEED_USERS) + 1;

        await prisma.perfUser.findUnique({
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
    )}ms cpuSys=${cpuSysMs.toFixed(2)}ms heapDelta=${deltaMemMB.toFixed(2)}MB`
  );

  return ms;
}

async function main() {
  console.log(
    `Running Prisma v7 benchmarks with ITERATIONS=${ITERATIONS}, CONCURRENCY=${CONCURRENCY} ...`
  );

  const rawMs = await runWithStats("Prisma7-raw", benchPrismaV7Raw);
  const crudMs = await runWithStats("Prisma7-orm-crud", benchPrismaV7OrmCrud);
  const joinMs = await runWithStats("Prisma7-orm-join", benchPrismaV7OrmJoin);

  console.log("\nPrisma v7 benchmark results (lower is better, ms):");
  console.log(`Prisma v7 raw      : ${rawMs.toFixed(2)} ms`);
  console.log(`Prisma v7 ORM CRUD : ${crudMs.toFixed(2)} ms`);
  console.log(`Prisma v7 ORM join : ${joinMs.toFixed(2)} ms`);
}

main()
  .catch((err) => {
    console.error("Prisma v7 benchmark error:", err);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
