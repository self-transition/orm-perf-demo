## ORM Performance Comparison Demo (Drizzle / Kysely / Prisma)

This demo project uses Node.js + TypeScript + Postgres and shows:

- Drizzle ORM (`src/drizzle-demo.ts`)
- Kysely (`src/kysely-demo.ts`)
- Prisma ORM (`src/prisma-demo.ts`)
- A simple benchmark script (`src/benchmark.ts`)

> Important: Run this project against a **separate, dedicated database**, for example `orm_perf_demo`, so you do not affect existing application data. The examples do not change database permissions; they only create their own test tables in the specified database.

### 1. Environment setup

1. Make sure Postgres is running on `localhost:5432` with username/password both `prisma` (adjust as needed).
2. Create a new database (recommended name):

```bash
createdb orm_perf_demo -U prisma
```

3. Install dependencies in the project directory:

```bash
cd orm-perf-demo
npm install
```

4. Copy the `.env` template and adjust as needed:

```bash
cp .env.example .env
```

The default connection string is:

```bash
DATABASE_URL=postgresql://prisma:prisma@localhost:5432/orm_perf_demo
```

### 2. Minimal example for each ORM

- Drizzle:

```bash
npm run start:drizzle
```

- Kysely:

```bash
npm run start:kysely
```

- Prisma:

For the first run you need to generate the client and apply migrations (the minimal schema is in `prisma/schema.prisma`):

```bash
npm exec prisma generate
npm exec prisma migrate dev --name init
```

Then run the example:

```bash
npm run start:prisma
```

### 3. Benchmark script

`src/benchmark.ts` does the following: for each ORM it runs a batch of operations that **insert one record and immediately query it back by primary key**. The default number of iterations is 5000 (you can change it via environment variables):

```bash
BENCH_ITERATIONS=5000 npm run bench
```

The output looks like:

```text
Running benchmarks with ITERATIONS=5000 ...

Benchmark results (lower is better, ms):
Drizzle: xxxx.xx ms
Kysely : xxxx.xx ms
Prisma : xxxx.xx ms
```

Notes: to keep the script simple and controlled:

- Each ORM uses its own test table (prefix `perf_demo_...`) so it does not affect your application tables.
- It does not cover complex relations or pagination; it only measures the typical round-trip performance of a **simple write + read**.
- It does not intentionally optimize for bulk inserts, connection pooling, or other advanced usage; the goal is to compare baseline overhead between ORMs.

### 4. Performance and resource overhead (theoretical & expected)

The comparison below is based on official docs and community experience and should be treated as a **trend-level expectation**. For concrete numbers, rely on benchmarks you run on your own machine.

- **Drizzle ORM**
  - Query performance: typically very close to using the `pg` driver directly (for simple CRUD scenarios the extra overhead is usually only a few percent).
  - Resource usage: small runtime code size, no extra processes or complex state management, so memory usage is relatively low.
  - Takeaway: in simple read/write scenarios like this demo, Drizzle is expected to be the lightest option and closest to “raw SQL”.

- **Kysely**
  - Query performance: also a type-safe SQL builder with a very thin abstraction layer, so performance is usually close to the raw driver.
  - Resource usage: similar to Drizzle, with no separate query engine or ORM session, so extra CPU/memory overhead is limited.
  - Takeaway: expected to perform similarly to Drizzle; the exact winner can depend on how you write queries and details like your TS config.

- **Prisma ORM**
  - Query performance: uses a Rust-powered query engine to build and execute SQL. Compared to older Prisma 1 and traditional JS ORMs it is already very fast; in real-world cases single-row CRUD latency is often only slightly slower than handwritten SQL.
  - Resource usage: introduces a separate query engine binary and a serialization layer, so memory usage and startup cost are somewhat higher than Drizzle / Kysely.
  - Takeaway: in absolute performance it is usually a bit slower than “thin abstraction” tools like Drizzle/Kysely, but it offers a stronger developer experience for complex schemas, relations, and type inference.

Overall, for a high-frequency scenario like this demo’s “simple insert + query”, you can expect:

- Drizzle / Kysely: usually the closest tier to raw SQL, handling slightly more requests per unit time with lower memory usage.
- Prisma: still fast enough for most cases, but in extremely latency-sensitive scenarios it may introduce a small extra overhead compared to the other two.

To get results closest to your production environment, it is recommended to:

1. Run `npm run bench` on your own machine and observe how long each ORM takes with the same iteration count.
2. Based on your workload patterns (read-heavy vs write-heavy, complex relations, large-table pagination, etc.), extend the benchmark scripts to better match your real load and compare again.
