### 4.1 Group 1: raw baseline (Prisma using `$queryRawUnsafe`)

#### 4.1.1 Total time comparison (ms)

| ORM | Total time (ms) | Relative to Kysely (approx) |
|-----------|-------------:|-----------------------:|
| Drizzle | 7587.47 | 1.74 |
| Kysely | 4370.00 | 1.00 |
| Prisma v6 | 5606.49 | 1.28 |
| Prisma v7 | 7255.26 | 1.66 |

#### 4.1.2 Estimated average time per SQL operation

- Each loop does **1 INSERT + 1 SELECT**, so **2 SQL operations** in total
- Each ORM executes about **4000 SQL** operations (`ITERATIONS=2000`)

| ORM | Total time (ms) | Approx time per SQL (ms) |
|-----------|-------------:|----------------------:|
| Drizzle | 7587.47 | ≈ 1.90 |
| Kysely | 4370.00 | ≈ 1.09 |
| Prisma v6 | 5606.49 | ≈ 1.40 |
| Prisma v7 | 7255.26 | ≈ 1.81 |

### 4.2 Group 2: ORM benchmarks (all using ORM APIs)

#### 4.2.1 Total time for single-table CRUD (ms)

| ORM           | Total time (ms) | Relative to Kysely (approx) |
|---------------|-------------:|-----------------------:|
| Drizzle ORM | 14390.37  | 2.96 |
| Kysely ORM | 4869.35  | 1.00 |
| Prisma v6 ORM | 10789.00  | 2.22 |
| Prisma v7 ORM | 13060.00  | 2.68 |

#### 4.2.2 Estimated average time per SQL (single-table CRUD)

Similarly, each ORM executes about 4000 SQL operations (`ITERATIONS=2000`):

| ORM           | Total time (ms) | Approx time per SQL (ms) |
|---------------|-------------:|----------------------:|
| Drizzle ORM | 14390.37  | ≈ 3.60 |
| Kysely ORM | 4869.35  | ≈ 1.22 |
| Prisma v6 ORM | 10789.00  | ≈ 2.70 |
| Prisma v7 ORM | 13060.00  | ≈ 3.27 |

#### 4.2.3 Total time for large-table join (ms)

| ORM                 | Total time (ms) | Relative to Kysely (approx) |
|---------------------|-------------:|-----------------------:|
| Drizzle ORM join | 1606.34  | 1.39 |
| Kysely ORM join | 1154.72  | 1.00 |
| Prisma v6 ORM join | 2438.43  | 2.11 |
| Prisma v7 ORM join | 3620.13  | 3.14 |

#### 4.2.4 Estimated average time per SQL (large-table join)

In the large-table join scenario, each ORM executes about 2000 join queries.

| ORM                 | Total time (ms) | Approx time per SQL (ms) |
|---------------------|-------------:|----------------------:|
| Drizzle ORM join | 1606.34  | ≈ 0.80 |
| Kysely ORM join | 1154.72  | ≈ 0.58 |
| Prisma v6 ORM join | 2438.43  | ≈ 1.22 |
| Prisma v7 ORM join | 3620.13  | ≈ 1.81 |

### 4.3 Runtime resources (CPU / memory)

- Raw-ish scenario (`npm run bench`)
  - Drizzle-raw: user ≈ 1559.40ms, sys ≈ 182.36ms, heap delta ≈ 12.16MB
  - Kysely-raw: user ≈ 589.73ms, sys ≈ 112.30ms, heap delta ≈ -4.41MB
  - Prisma-raw: user ≈ 1065.65ms, sys ≈ 325.52ms, heap delta ≈ 8.40MB

- ORM scenario (`npm run bench:orm`)
  - Single-table CRUD - Drizzle: user ≈ 1622.98ms, sys ≈ 174.41ms, heap delta ≈ -5.31MB
  - Single-table CRUD - Kysely: user ≈ 614.22ms, sys ≈ 134.65ms, heap delta ≈ 5.16MB
  - Single-table CRUD - Prisma v6: user ≈ 2852.32ms, sys ≈ 477.94ms, heap delta ≈ 7.04MB
  - Large-table join - Drizzle: user ≈ 621.40ms, sys ≈ 51.94ms, heap delta ≈ 1.62MB
  - Large-table join - Kysely: user ≈ 241.70ms, sys ≈ 55.96ms, heap delta ≈ -6.52MB
  - Large-table join - Prisma v6: user ≈ 816.74ms, sys ≈ 172.44ms, heap delta ≈ 1.16MB

- Prisma v7 resource statistics
  - Prisma v7 raw: user ≈ 1584.01ms, sys ≈ 142.15ms, heap delta ≈ 13.83MB
  - Prisma v7 ORM CRUD: user ≈ 3774.36ms, sys ≈ 288.74ms, heap delta ≈ -5.16MB
  - Prisma v7 ORM join: user ≈ 1436.79ms, sys ≈ 116.56ms, heap delta ≈ -6.90MB

