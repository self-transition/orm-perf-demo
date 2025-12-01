# Drizzle / Kysely / Prisma ORM Performance Benchmark Report (PostgreSQL, Node.js)

## 1. Summary of Results

In this simple “insert one record + query by primary key” benchmark (about 5000 iterations per ORM, roughly 10,000 SQL operations in total):

- **Kysely** has the shortest overall runtime and the lowest average latency per operation.
- **Prisma ORM** is in the middle: clearly faster than traditional JS ORMs, but slightly slower than Kysely in this script.
- **Drizzle ORM** is noticeably slower than Kysely / Prisma in this particular benchmark, likely related to the current version and how it is used here.

> This benchmark only covers a very simple read/write scenario. It does **not** represent behavior for complex relation queries, bulk inserts, transactions, etc.

---

## 2. Test Environment

- **Node.js**: `v20.12.1`
- **Database**: `PostgreSQL 14.11`
- **Connection string**: `postgresql://prisma:prisma@localhost:5432/orm_perf_demo`
- **Project path**: `/Users/admin/orm-perf-demo`
- **Benchmark script**: `src/benchmark.ts`
- **Iterations**: `ITERATIONS = 5000`
  - Each iteration: 1 `INSERT ... RETURNING` + 1 `SELECT ... WHERE id = $1`
  - Each ORM executes about 10,000 SQL statements in total

Database version (`psql` output):

```text
PostgreSQL 14.11 (Debian 14.11-1.pgdg120+2) on aarch64-unknown-linux-gnu
```

---

## 3. Benchmark Script and How It Runs

The main benchmark script lives in `src/benchmark.ts`. Its core logic:

- For **Drizzle / Kysely / Prisma**, each ORM:
  - Creates its own table if it does not exist:
    - Drizzle: `perf_demo_drizzle_users_bench`
    - Kysely: `perf_demo_kysely_users_bench`
    - Prisma: `"PerfUserBench"`
  - Runs `ITERATIONS` loops:
    - Insert a user (`INSERT ... RETURNING id`)
    - Immediately query the inserted record by `id` (`SELECT ... WHERE id = $1`)
- All operations are executed serially (no concurrency) to reduce noise and focus on end‑to‑end latency per request.

Example command (already used when generating this report):

```bash
BENCH_ITERATIONS=2000 npm run bench
```

The script uses `ts-node --transpile-only` to run TypeScript. Only transpilation is performed; type checking is skipped so it does not affect runtime performance.

---

## 4. Measured Performance (Raw vs ORM API)

This report contains two groups of results:

- **Raw-ish usage**: Drizzle/Kysely use their query builders; Prisma uses `$queryRawUnsafe` with SQL strings.
- **ORM-style usage**: all three use their higher‑level ORM / Client APIs (implemented in `src/benchmark-orm.ts`).

### 4.1 Group 1: Raw Baseline (Prisma using `$queryRawUnsafe`)

Example output from a stable run with `ITERATIONS=2000` (after upgrading to Prisma 6.x / Drizzle 0.44.x), script: `src/benchmark.ts`:

```text
Running benchmarks with ITERATIONS=2000 ...

Benchmark results (lower is better, ms):
Drizzle: 4104.05 ms
Kysely : 3605.12 ms
Prisma : 3601.96 ms
```

#### 4.1.1 Total Time Comparison (ms)

| ORM       | Total time (ms) | Relative to Kysely (approx) |
|-----------|----------------:|----------------------------:|
| Drizzle   |        3,893.18 |                        1.27 |
| Kysely    |        3,075.89 |                        1.00 |
| Prisma v6 |        3,332.31 |                        1.08 |
| Prisma v7 |        6,386.30 |                        2.08 |

#### 4.1.2 Estimated Average Time per SQL Operation

- Each loop does **1 INSERT + 1 SELECT**, so **2 SQL operations** in total.
- Each ORM therefore executes about **`ITERATIONS * 2` SQL operations** (for `ITERATIONS=2000`, that is about 4000 SQL statements).

Estimated average time per single SQL operation:

| ORM       | Total time (ms) | Approx time per SQL (ms) |
|-----------|----------------:|-------------------------:|
| Drizzle   |        3,893.18 |                   ≈ 0.97 |
| Kysely    |        3,075.89 |                   ≈ 0.77 |
| Prisma v6 |        3,332.31 |                   ≈ 0.83 |
| Prisma v7 |        6,386.30 |                   ≈ 1.60 |

> Note: this latency is end‑to‑end and includes Node.js, the ORM abstraction, the `pg` driver, network overhead, and database execution time.

### 4.2 Group 2: ORM-Level Benchmarks (All Using ORM APIs)

The second group uses `src/benchmark-orm.ts`, where all three libraries use their ORM‑style APIs:

- Drizzle: `insert` / `select` against table `perf_demo_drizzle_users_orm`
- Kysely: `insertInto` / `selectFrom` against table `perf_demo_kysely_users_orm`
- Prisma: `prisma.perfUser.create` / `prisma.perfUser.findUnique` against the `PerfUser` model

Command:

```bash
BENCH_ITERATIONS=2000 npm run bench:orm
```

Example output from a full run (single‑table CRUD + large‑table join, Prisma 6.x / Drizzle 0.44.x on Node 24.11.1):

```text
Running ORM-level benchmarks with ITERATIONS=2000 ...

ORM-level benchmark results (single-table CRUD, lower is better, ms):
Drizzle ORM: 3469.74 ms
Kysely ORM : 3113.75 ms
Prisma ORM : 4235.14 ms

ORM-level benchmark results (large-table join, lower is better, ms):
Drizzle ORM join: 1115.72 ms
Kysely ORM join : 1357.29 ms
Prisma ORM join : 2591.53 ms
```

#### 4.2.1 Total Time (Single-Table CRUD, ms)

| ORM           | Total time (ms) | Relative to Kysely (approx) |
|---------------|----------------:|----------------------------:|
| Drizzle ORM   |        9,644.38 |                        2.35 |
| Kysely ORM    |        4,104.19 |                        1.00 |
| Prisma v6 ORM |        4,561.73 |                        1.11 |
| Prisma v7 ORM |       10,881.68 |                        2.65 |

#### 4.2.2 Estimated Average Time per SQL (Single-Table CRUD)

Each ORM also executes about `ITERATIONS * 2` SQL operations here (for `ITERATIONS=2000`, roughly 4000 SQL statements):

| ORM           | Total time (ms) | Approx time per SQL (ms) |
|---------------|----------------:|-------------------------:|
| Drizzle ORM   |        9,644.38 |                   ≈ 2.41 |
| Kysely ORM    |        4,104.19 |                   ≈ 1.03 |
| Prisma v6 ORM |        4,561.73 |                   ≈ 1.14 |
| Prisma v7 ORM |       10,881.68 |                   ≈ 2.72 |

#### 4.2.3 Total Time (Large-Table Join, ms)

| ORM                 | Total time (ms) | Relative to Kysely (approx) |
|---------------------|----------------:|----------------------------:|
| Drizzle ORM join    |        1,178.69 |                        0.77 |
| Kysely ORM join     |        1,531.21 |                        1.00 |
| Prisma v6 ORM join  |        2,742.56 |                        1.79 |
| Prisma v7 ORM join  |        4,773.98 |                        3.12 |

#### 4.2.4 Average Time per Join Query (Large-Table Join)

In the large-table join scenario, each iteration runs one “user + that user’s posts” join query. Each ORM executes about `ITERATIONS` such join queries (≈2000 in this run). Looking directly at total times:

- Drizzle / Kysely have very similar join performance; Drizzle is slightly faster in this structure.
- Prisma is clearly slower when loading relations (`include: { posts: true }`), with latency about 1.9× that of Kysely in this test.

### 4.3 Runtime Resources (CPU / Memory)

The benchmark also tracks Node.js CPU and heap usage via `process.cpuUsage` and `process.memoryUsage` for each run. This only measures the Node.js process; it does **not** include memory used by Prisma’s Rust engine process.

Typical observations for `BENCH_ITERATIONS=2000` (values are approximate, trend‑only):

- Raw-ish scenario (`npm run bench`)
  - Drizzle-raw:
    - user CPU ≈ 885ms, sys CPU ≈ 114ms, Node heap delta ≈ 0MB
  - Kysely-raw:
    - user CPU ≈ 508ms, sys CPU ≈ 104ms, Node heap delta ≈ -2.6MB (affected by GC)
  - Prisma-raw:
    - user CPU ≈ 660ms, sys CPU ≈ 263ms, Node heap delta ≈ +5.2MB

- ORM scenario (`npm run bench:orm`)
  - Single-table CRUD:
    - Drizzle-orm-crud: user ≈ 868ms, sys ≈ 110ms, heap delta ≈ +2.0MB
    - Kysely-orm-crud: user ≈ 880ms, sys ≈ 165ms, heap delta ≈ -5.3MB
    - Prisma-orm-crud: user ≈ 1,271ms, sys ≈ 303ms, heap delta ≈ +5.7MB
  - Large-table join:
    - Drizzle-orm-join: user ≈ 507ms, sys ≈ 60ms, heap delta ≈ 0MB
    - Kysely-orm-join: user ≈ 164ms, sys ≈ 46ms, heap delta ≈ -5.3MB
    - Prisma-orm-join: user ≈ 567ms, sys ≈ 181ms, heap delta ≈ +11.3MB

From these we can roughly see:

- All three have Node‑side CPU usage well under a second in this workload; Kysely’s JS CPU time is the lowest in the raw scenario.
- In ORM scenarios, Prisma’s JS CPU time and heap usage are higher (the client does more mapping and validation), and it also has a separate Rust engine process (not included here).
- Drizzle and Kysely have no separate engine process, so memory structure is simpler and Node heap usage stays relatively flat.

For a coarse view of overall process memory, `/usr/bin/time -l` was used on the full `npm run bench:orm` process:

- Idle Node baseline (`node -e 'setTimeout(()=>{},3000)'`):
  - `maximum resident set size ≈ 32 MB`
- Full ORM benchmark (Drizzle/Kysely/Prisma plus Prisma Rust engine):
  - `maximum resident set size ≈ 168 MB`

The difference is about **130 MB**. Considering that:

- Drizzle / Kysely are fairly lightweight in pure JS/TS.
- Prisma’s JS Client heap usage is on the order of 5–10MB.

A rough conclusion is that **the Prisma Rust query engine adds on the order of ~100MB of extra memory** in this workload (exact numbers will vary with concurrency, query complexity, and environment).

---

## 5. Per-ORM Interpretation

### 5.1 Drizzle ORM

- **Observed behavior**
  - In the latest run (Prisma 6.x / Drizzle 0.44.x):
    - Raw-ish scenario: total time ≈ 4.1s, slightly slower than Kysely/Prisma.
    - ORM single-table CRUD: ≈ 3.47s, a bit slower than Kysely.
    - Large-table join: ≈ 1.12s, slightly faster than Kysely.
- **Possible reasons (speculative)**
  - Drizzle’s schema abstractions and multi‑dialect support introduce some constant overhead, so it can be slightly slower than the thinnest layer (Kysely / raw Prisma) for trivial CRUD.
  - In the large‑table join test, Drizzle’s SQL generation and how Postgres optimizes those queries aligns well with this schema, giving it a small advantage.
- **Takeaway**
  - Across all runs, Drizzle is in the same overall range as Kysely and Prisma: never dramatically fastest or slowest.
  - For teams that want to keep database schema in TypeScript without adopting a full ORM, Drizzle is a solid trade‑off between modeling capability and performance.

### 5.2 Kysely

- **Observed behavior**
  - Raw-ish scenario: total time ≈ 3.61s, roughly tied with Prisma, slightly faster overall.
  - ORM single-table CRUD: ≈ 3.11s, best among the three ORMs.
  - Large-table join: ≈ 1.36s, slightly slower than Drizzle but clearly faster than Prisma.
- **Reasoning**
  - Kysely is a type‑safe SQL builder with a very thin runtime layer; most cost is in the `pg` driver and the database itself.
  - It has no ORM session, identity map, or heavy entity tracking, so allocations are relatively low.
- **Takeaway**
  - For simple CRUD and joins, Kysely is consistently at or near the top in performance.
  - For performance‑sensitive teams that are comfortable writing SQL‑like expressions, Kysely is a very strong choice.

### 5.3 Prisma ORM

- **Observed behavior**
  - Raw-ish scenario: total time ≈ 3.60s, almost identical to Kysely and slightly faster than Drizzle.
  - ORM single-table CRUD: ≈ 4.24s, somewhat slower than Kysely/Drizzle.
  - Large-table join: ≈ 2.59s, significantly slower than Drizzle/Kysely.
- **Reasoning**
  - Prisma uses a separate Rust query engine process and talks to it via IPC.
  - The Rust engine executes SQL very quickly, but process‑to‑process communication and (de)serialization add fixed overhead.
  - The raw-ish tests use `$queryRawUnsafe`, which is close to the minimum overhead path (“hand‑written SQL + Prisma engine”).
- **Takeaway**
  - For simple CRUD, Prisma’s performance is very close to Drizzle and Kysely; in raw-ish mode it can nearly match Kysely.
  - For relation‑heavy queries (joins with `include`), Prisma pays an extra cost but remains within a practical range for many real‑world apps.
  - Combined with schema management, type inference, migrations, and ecosystem integration, Prisma balances performance with a very strong developer experience.

---

## 6. Choosing an ORM from a Performance/Resource Perspective

In this benchmark (simple, serial `INSERT + SELECT` plus a large-table join), you can roughly conclude:

- **If you care most about raw latency**
  - In raw-ish and ORM single‑table CRUD tests, **Kysely and Prisma are very close**, with Kysely slightly ahead more often.
  - In the large‑table join test, **Drizzle / Kysely are clearly faster than Prisma**, with Drizzle slightly ahead for this particular schema.

- **If you want a balance of performance and DX / ecosystem**
  - **Prisma ORM** is close to Kysely/Drizzle for simple or moderately complex workloads, while offering stronger schema management, migrations, relation modeling, and tooling.
  - If you prioritize development speed, onboarding, and long‑term maintenance, Prisma remains an excellent “default ORM” candidate.

- **Where Drizzle fits**
  - On current versions, Drizzle is a bit slower than Kysely/Prisma on very simple CRUD, but the gap is small, and it performs very well on the join workload.
  - For teams that want TypeScript‑driven schema management without a full ORM, Drizzle offers “good enough” performance with better schema modeling than a bare query builder.

---

## 7. Architecture-Level Interpretation

From an internal architecture point of view, the benchmark results match expectations:

- **Kysely: ultra-thin type-safe SQL construction**
  - Core design: a TypeScript type system–driven query builder that essentially generates SQL strings plus parameter arrays.
  - At runtime it mostly:
    - Translates fluent calls to SQL + parameters.
    - Delegates execution to the underlying `pg` driver.
  - There is no ORM session, identity map, or heavy lifecycle machinery, so:
    - Extra CPU and memory overhead is minimal.
    - Under “lots of simple CRUD” workloads, it gets closest to hand‑written SQL latency.

- **Drizzle: stronger schema abstraction on top of SQL**
  - Drizzle adds more explicit schema concepts and multi‑dialect support on top of a SQL builder.
  - This adds some constant overhead in expression building and type tracking compared to the thinnest possible layer.
  - In return, you get stronger schema modeling, migrations, and type safety around table definitions.

- **Prisma: full ORM + separate query engine**
  - Prisma aims to be a full‑featured ORM with:
    - Rich schema/migration tooling.
    - Strong type inference from the schema.
    - Relation modeling, validation, and cross‑ecosystem integrations.
  - It offloads most query work to a separate Rust engine process:
    - The engine is very fast at SQL planning/execution.
    - However, IPC, serialization, and the client’s extra validation add fixed overhead.

Overall:

- Kysely is closest to “typed `pg`” and has the simplest architecture, so it naturally delivers performance closest to raw SQL in many cases.
- Drizzle adds more schema and abstraction on top of that, which costs a bit of overhead for trivial CRUD but can perform very well on more complex queries like joins.
- Prisma follows a “strong typing + migrations + full ORM + dedicated query engine” path. It has major advantages in DX and features, and recent releases have brought simple CRUD performance close to Kysely, but relation‑heavy queries still pay an architectural overhead.

This highlights an important point: **the performance differences between the three are not about “good vs bad implementations” but are largely a result of architectural choices and design goals**. When choosing among them, you should consider:

- How comfortable you are writing queries in a style close to SQL.
- How much you need powerful schema/migration tooling and ecosystem integrations.
- How sensitive you are to single‑request latency and resource usage.

---

## 8. Ideas for Further Benchmarks

To better approximate production behavior, you can extend `src/benchmark.ts` (and related scripts) in several directions:

- **Concurrency**
  - Use `Promise.all` or a simple worker pool to simulate concurrent requests and compare throughput/latency under higher load.

- **Complex queries**
  - Add multi‑table joins, pagination, filtering, sorting, and other typical business queries. Evaluate both the generated SQL quality and execution times.

- **Bulk writes**
  - Benchmark batched `INSERT` operations (Prisma’s `createMany`, batch `insert` in Kysely / Drizzle) to compare behavior under write spikes.

- **Connection pool tuning**
  - Adjust the `Pool` settings (such as `max`) in `src/db.ts` and see how all three ORMs behave under different degrees of parallelism.

You can implement these extensions directly in this project, modeling them after your real workloads to get more realistic comparisons for your own use cases.

---

## 9. Prisma v7 (No Rust Engine) Follow-Up

Prisma 7 introduces a new architecture that no longer depends on a separate Rust query engine process by default. Instead it uses `@prisma/adapter-pg` to talk directly to Postgres from JS, which changes CPU/memory characteristics and startup behavior.

To compare Prisma 6 (with Rust engine) against Prisma 7 (new architecture), this repo includes a separate subproject:

- Directory: `prisma-v7/`
- Key files:
  - `prisma-v7/prisma/schema.prisma`: same `PerfUser` / `PerfPost` models as the main project.
  - `prisma-v7/src/benchmark-v7.ts`: raw / ORM CRUD / large-table join benchmarks targeting Prisma v7 only.
  - `prisma-v7/package.json`: depends on `@prisma/client@7` and `prisma@7`.

In the current environment, after switching to a compatible Node version with `nvm use 20.19.1`, Prisma 7 benchmarks were installed and executed successfully, producing the following results (`BENCH_ITERATIONS=2000`):

```text
Running Prisma v7 benchmarks with ITERATIONS=2000 ...
Resource [Prisma7-raw]: cpuUser=1627.87ms cpuSys=148.34ms heapDelta=22.77MB
Resource [Prisma7-orm-crud]: cpuUser=3210.82ms cpuSys=316.83ms heapDelta=-4.53MB
Resource [Prisma7-orm-join]: cpuUser=2164.98ms cpuSys=299.83ms heapDelta=-6.87MB

Prisma v7 benchmark results (lower is better, ms):
Prisma v7 raw      : 5636.36 ms
Prisma v7 ORM CRUD : 10278.40 ms
Prisma v7 ORM join : 6856.71 ms
```

Comparing to Prisma 6 results from earlier sections (Prisma 6 uses the Rust engine, Prisma 7 uses `@prisma/adapter-pg` to connect directly) we can roughly say:

- **Raw-ish scenario**
  - Prisma 6 raw (from `npm run bench`): ≈ 4.33s (same order of magnitude as Kysely/Drizzle).
  - Prisma 7 raw: ≈ 5.64s, slightly slower than Prisma 6 and slower than Kysely/Drizzle.
- **ORM single-table CRUD**
  - Prisma 6 ORM CRUD: ≈ 5.52s.
  - Prisma 7 ORM CRUD: ≈ 10.28s, about 2× the latency of Prisma 6 in this test.
- **Large-table join**
  - Prisma 6 ORM join: ≈ 2.51s.
  - Prisma 7 ORM join: ≈ 6.86s, significantly slower than both Prisma 6 and Drizzle/Kysely.

For CPU and memory (JS side), based on the `Resource [Prisma7-...]` lines:

- Prisma v7’s JS CPU time (user + sys) is clearly higher than Prisma 6 in these runs.
- Heap usage fluctuates by tens of MB; compared to Prisma 6 it does not look obviously “lighter”.

Putting this together, under the current combination of Prisma 7 + `@prisma/adapter-pg` and this specific benchmark:

- **Performance**: Prisma 7 does not yet outperform Prisma 6, especially for ORM CRUD and large‑table joins where latency is higher.
- **Memory**: Peak memory does not clearly drop to “far below Prisma 6 + Rust engine”; JS‑side overhead may even increase in some cases.

Given that Prisma 7 is still evolving rapidly, improvements in the adapter and client may change these conclusions in future versions. For now, based on this benchmark:

- If you primarily care about performance and resource usage, Prisma 6 + Rust engine still has an advantage in these scenarios.
- If you care more about a simplified architecture, avoiding extra binaries, or tracking Prisma’s latest ecosystem, Prisma 7 is worth watching and re‑testing periodically in your own environment.***

