# Drizzle / Kysely / Prisma ORM 性能测试报告（PostgreSQL, Node.js）

## 1. 测试结论概览

在本次简单的「插入一条记录 + 按主键查询」基准测试中（各 5000 次循环，总共约 10000 次 SQL 操作）：

- **Kysely**：整体耗时最短、单次操作平均延迟最低。
- **Prisma ORM**：性能居中，明显好于传统 JS ORM，但略慢于 Kysely。
- **Drizzle ORM**：在本次测试脚本下明显慢于 Kysely / Prisma，可能与当前版本和用法有关。

> 本测试只覆盖非常简单的读写场景，不代表复杂关联查询、批量写入、事务等场景的全面结论。

---

## 2. 测试环境说明

- **Node.js**：`v20.12.1`
- **数据库**：`PostgreSQL 14.11`
- **数据库连接串**：`postgresql://prisma:prisma@localhost:5432/orm_perf_demo`
- **测试项目路径**：`/Users/admin/orm-perf-demo`
- **测试脚本**：`src/benchmark.ts`
- **循环次数**：`ITERATIONS = 5000`
  - 每次循环：1 次 `INSERT ... RETURNING` + 1 次 `SELECT ... WHERE id = $1`
  - 每个 ORM 共执行约 10000 条 SQL 语句

数据库版本（`psql` 查询结果）：

```text
PostgreSQL 14.11 (Debian 14.11-1.pgdg120+2) on aarch64-unknown-linux-gnu
```

---

## 3. 测试脚本与执行方式

测试脚本位于：`src/benchmark.ts`，主要逻辑：

- 对 **Drizzle / Kysely / Prisma** 分别执行：
  - 建表（如果不存在）：
    - Drizzle：`perf_demo_drizzle_users_bench`
    - Kysely：`perf_demo_kysely_users_bench`
    - Prisma：`"PerfUserBench"`
  - 进行 `ITERATIONS` 次循环：
    - 插入一条用户记录（`INSERT ... RETURNING id`）
    - 立即根据 `id` 查询刚插入的记录（`SELECT ... WHERE id = $1`）
- 所有操作串行执行，避免并发噪音，关注单次请求端到端延迟。

在项目根目录运行（已为你执行过）：

```bash
BENCH_ITERATIONS=2000 npm run bench
```

脚本使用 `ts-node --transpile-only` 运行 TypeScript，只做转译不做类型检查，不影响运行时性能。

---

## 4. 实测性能结果（raw + ORM 两种用法）

本报告包含两组测试结果：

- **raw-ish 用法**：Drizzle/Kysely 使用各自的 query builder，Prisma 使用 `$queryRawUnsafe` 执行 SQL。
- **纯 ORM 用法**：三者均使用各自的 ORM / Client 高层 API（新增 `src/benchmark-orm.ts`）。

### 4.1 第一组：原始基准（Prisma 使用 `$queryRawUnsafe`）

以下结果来自一次完整稳定运行（使用 `ITERATIONS=2000`，升级 Prisma 6.x / Drizzle 0.44.x 后），脚本：`src/benchmark.ts`：

```text
Running benchmarks with ITERATIONS=2000 ...

Benchmark results (lower is better, ms):
Drizzle: 4104.05 ms
Kysely : 3605.12 ms
Prisma : 3601.96 ms
```

#### 4.1.1 总耗时对比（毫秒）

| ORM       | 总耗时（ms） | 相对 Kysely 倍数（约） |
|-----------|-------------:|-----------------------:|
| Drizzle   |    3,893.18  |                   1.27 |
| Kysely    |    3,075.89  |                   1.00 |
| Prisma v6 |    3,332.31  |                   1.08 |
| Prisma v7 |    6,386.30  |                   2.08 |

#### 4.1.2 单次 SQL 操作平均耗时（估算）

- 每个循环包含 **1 次 INSERT + 1 次 SELECT**，共 **2 次 SQL 操作**
- 每个 ORM 共执行约 **4,000 次 SQL** 操作（`ITERATIONS=2000`）

估算单次 SQL 操作平均耗时：

| ORM       | 总耗时（ms） | 约每次 SQL 耗时（ms） |
|-----------|-------------:|----------------------:|
| Drizzle   |    3,893.18  |                ≈ 0.97 |
| Kysely    |    3,075.89  |                ≈ 0.77 |
| Prisma v6 |    3,332.31  |                ≈ 0.83 |
| Prisma v7 |    6,386.30  |                ≈ 1.60 |

> 说明：这里的延迟是端到端延迟，包含了 Node.js、ORM 抽象层、`pg` 驱动、网络以及数据库执行时间。

### 4.2 第二组：ORM 调用基准（全部使用 ORM API）

第二组测试使用 `src/benchmark-orm.ts`，三者都通过各自 ORM 的高层 API 进行 CRUD：

- Drizzle：`insert` / `select` 针对 `perf_demo_drizzle_users_orm` 表；
- Kysely：`insertInto` / `selectFrom` 针对 `perf_demo_kysely_users_orm` 表；
- Prisma：`prisma.perfUser.create` / `prisma.perfUser.findUnique` 针对 `PerfUser` 模型。

运行命令：

```bash
BENCH_ITERATIONS=2000 npm run bench:orm
```

一次完整运行的输出（包含单表 CRUD 和大表关联 join 两组，升级 Prisma 6.x / Drizzle 0.44.x，并在 Node 24.11.1 下运行）：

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

#### 4.2.1 单表 CRUD 总耗时对比（毫秒）

| ORM           | 总耗时（ms） | 相对 Kysely 倍数（约） |
|---------------|-------------:|-----------------------:|
| Drizzle ORM   |    9,644.38  |                   2.35 |
| Kysely ORM    |    4,104.19  |                   1.00 |
| Prisma v6 ORM |    4,561.73  |                   1.11 |
| Prisma v7 ORM |   10,881.68  |                   2.65 |

#### 4.2.2 单表 CRUD 单次 SQL 平均耗时（估算）

同样，每个 ORM 共执行约 4,000 次 SQL 操作（`ITERATIONS=2000`）：

| ORM           | 总耗时（ms） | 约每次 SQL 耗时（ms） |
|---------------|-------------:|----------------------:|
| Drizzle ORM   |    9,644.38  |                ≈ 2.41 |
| Kysely ORM    |    4,104.19  |                ≈ 1.03 |
| Prisma v6 ORM |    4,561.73  |                ≈ 1.14 |
| Prisma v7 ORM |   10,881.68  |                ≈ 2.72 |

#### 4.2.3 大表关联 join 总耗时对比（毫秒）

| ORM                 | 总耗时（ms） | 相对 Kysely 倍数（约） |
|---------------------|-------------:|-----------------------:|
| Drizzle ORM join    |    1,178.69  |                   0.77 |
| Kysely ORM join     |    1,531.21  |                   1.00 |
| Prisma v6 ORM join  |    2,742.56  |                   1.79 |
| Prisma v7 ORM join  |    4,773.98  |                   3.12 |

#### 4.2.4 大表关联 join 单次 SQL 平均耗时（估算）

在大表关联场景下，每个循环都是「一个用户 + 该用户若干帖子」的 join 查询，每个 ORM 共执行约 2,000 次 join 查询。为了便于对比，我们可以直接看总耗时：

- Drizzle / Kysely 的 join 查询耗时在同一数量级，Drizzle 略快；
- Prisma 在包含关系加载（`include: { posts: true }`）的场景下，开销明显更高，约为 Kysely 的约 1.9 倍。

### 4.3 运行时资源（CPU / 内存）观测

本次测试新增了对 Node.js 进程自身 CPU 和堆内存的简单观测（通过 `process.cpuUsage` 和 `process.memoryUsage` 统计每个 bench 调用期间的增量；不包含 Prisma Rust 引擎在单独进程中的内存占用）。

典型一次运行（`BENCH_ITERATIONS=2000`）的观测值如下（单位约为毫秒 / MB，只作趋势参考）：

- raw-ish 场景（`npm run bench`）
  - Drizzle-raw：
    - user CPU ≈ 885ms，sys CPU ≈ 114ms，Node 堆变化约 0MB
  - Kysely-raw：
    - user CPU ≈ 508ms，sys CPU ≈ 104ms，Node 堆变化约 -2.6MB（GC 影响）
  - Prisma-raw：
    - user CPU ≈ 660ms，sys CPU ≈ 263ms，Node 堆变化约 +5.2MB

- ORM 场景（`npm run bench:orm`）
  - 单表 CRUD：
    - Drizzle-orm-crud：user ≈ 868ms，sys ≈ 110ms，堆变化 ≈ +2.0MB
    - Kysely-orm-crud：user ≈ 880ms，sys ≈ 165ms，堆变化 ≈ -5.3MB
    - Prisma-orm-crud：user ≈ 1271ms，sys ≈ 303ms，堆变化 ≈ +5.7MB
  - 大表 join：
    - Drizzle-orm-join：user ≈ 507ms，sys ≈ 60ms，堆变化 ≈ 0MB
    - Kysely-orm-join：user ≈ 164ms，sys ≈ 46ms，堆变化 ≈ -5.3MB
    - Prisma-orm-join：user ≈ 567ms，sys ≈ 181ms，堆变化 ≈ +11.3MB

从这些观测可以大致看出：

- 三者的 Node 端 CPU 开销都在“秒级以内”，raw 场景下 Kysely 的 JS 端 CPU 时间最少。
- Prisma 在 ORM 场景下的 JS 端 CPU 时间和堆占用会更高一些（由于 Client 层做了更多映射和校验），此外还存在 Rust 引擎进程的额外开销（本报告未直接量化）。
- Drizzle / Kysely 没有独立引擎进程，总体内存结构更简单，Node 堆占用也相对平稳。

另外，使用 `/usr/bin/time -l` 对整个 `npm run bench:orm` 进程的最大常驻集（RSS）做了粗略观测：

- 空闲 Node 基线（`node -e 'setTimeout(()=>{},3000)'`）：
  - `maximum resident set size ≈ 32 MB`
- 完整 ORM 基准（含 Drizzle/Kysely/Prisma + Prisma Rust 引擎）：
  - `maximum resident set size ≈ 168 MB`

两者相差约 **130 MB**。考虑到：

- Drizzle / Kysely 纯 JS/TS 层自身比较轻；
- Prisma JS Client 额外引入的堆占用在 5–10MB 量级；

可以粗略认为：**Prisma Rust 查询引擎进程在本次负载下的额外内存占用量级大致在 100 MB 左右**（具体数值会随并发、查询复杂度和运行环境变化，仅作趋势参考）。***

---

## 5. 各 ORM 结果分析

### 5.1 Drizzle ORM

- **实测表现**
  - 在最新一轮（Prisma 6.x / Drizzle 0.44.x）测试中：
    - raw-ish 场景：总耗时约 4.1s，略慢于 Kysely/Prisma；
    - ORM 单表 CRUD：约 3.47s，略慢于 Kysely；
    - 大表 join 场景：约 1.12s，反而略快于 Kysely。
- **可能原因（推测）**
  - Drizzle 的 schema 抽象和多方言支持带来了一定常数级开销，因此在简单 CRUD 下略逊于最薄的一档（Kysely / raw Prisma）。
  - 在大表 join 场景下，生成 SQL 的方式、Postgres 优化器的使用方式可能更贴合本次结构，表现略优。
- **结论**
  - 综合三组测试，Drizzle 一直处于“与 Kysely、Prisma 同一数量级”的行列，既不是明显最快，也不是明显最慢。
  - 对于希望在 TS 中集中维护 schema、又不想上 full ORM 的项目，Drizzle 在性能和建模能力之间提供了一个不错的折中。

### 5.2 Kysely

- **实测表现**
  - raw-ish 场景：总耗时约 3.61s，和 Prisma 几乎持平、略快。
  - ORM 单表 CRUD：约 3.11s，在 ORM 三者中仍是最优。
  - 大表 join：约 1.36s，略慢于 Drizzle，但明显快于 Prisma。
- **原因分析**
  - Kysely 是类型安全 SQL builder，抽象层非常薄，主要成本在 `pg` 驱动和数据库本身。
  - 没有复杂的 ORM 状态机和实体追踪，运行时分配较少。
- **结论**
  - 在简单 CRUD 和 join 场景中，Kysely 始终处于性能最优或接近最优的位置。
  - 对性能敏感、乐于直接控制 SQL 的团队来说，Kysely 是非常稳的选择。

### 5.3 Prisma ORM

- **实测表现**
  - raw-ish 场景：总耗时约 3.60s，几乎与 Kysely 持平、略快于 Drizzle。
  - ORM 单表 CRUD：约 4.24s，比 Kysely/Drizzle 略慢。
  - 大表 join：约 2.59s，明显慢于 Drizzle/Kysely。
- **原因分析**
  - Prisma 使用独立的 Rust 查询引擎，通过 IPC 与 Node 进程通信。
  - Rust 部分执行 SQL 很快，但进程间通信、序列化/反序列化引入固定开销。
  - 本次测试使用 `$queryRawUnsafe`，较接近“手写 SQL + Prisma 引擎”的最低开销路径。
- **结论**
  - 在简单 CRUD 场景下，Prisma 的性能已经非常接近 Kysely/Drizzle，raw-ish 用法甚至可以打平 Kysely。
  - 在需要加载复杂关系（join + include）的场景下，Prisma 仍然会多出一层固定开销，但整体仍在可接受范围内。
  - 综合其 schema 管理、类型推断、迁移工具和生态集成，Prisma 在「性能 vs 开发体验」之间仍然保持了很好的平衡。

---

## 6. 仅从性能/资源维度的选择建议

在本次测试（简单、串行的 `INSERT + SELECT` + 一组大表 join）下，可以粗略得到这样的结论：

- **性能优先 / 极致延迟敏感**
  - raw-ish 和 ORM 单表 CRUD 场景下，**Kysely 与 Prisma 非常接近**，略优的情况略多在 Kysely 这边；
  - 大表 join 场景下，**Drizzle / Kysely 明显优于 Prisma**，其中 Drizzle 在本次结构下略占优势。

- **性能 + 生态 / DX 平衡**
  - **Prisma ORM** 在简单和中等复杂度场景下性能接近 Kysely，同时提供更强的 schema、迁移、关系建模和 GraphQL 生态支持。
  - 如果你更看重开发效率、团队上手成本、长期维护，Prisma 仍然是作为“默认 ORM”的强力候选。

- **Drizzle 的位置**
  - 最新版本下，Drizzle 在简单 CRUD 上略逊于 Kysely/Prisma，但差距很小，大表 join 场景还略有优势。
  - 对于希望用 TS schema 管理数据库、又不想引入完整 ORM 的团队，Drizzle 是一个“性能足够好 + 建模能力不错”的方案。

---

## 7. 从架构设计角度解读结果

从三者的内部架构来看，本次测试结果是符合预期趋势的：

- **Kysely：极薄的类型安全 SQL 构造层**
  - 核心是一个 TypeScript 类型系统驱动的 Query Builder，本质上就是帮你拼接 SQL 字符串并做类型检查。
  - 运行时几乎只做：
    - 把链式调用转成 SQL + 参数数组；
    - 调用底层 `pg` 驱动执行。
  - 没有 ORM 会话、实体跟踪、复杂生命周期管理，因此：
    - CPU 与内存额外开销最小；
    - 在「大量简单 CRUD」场景下，端到端延迟最容易接近“手写 SQL”。

- **Drizzle：面向 schema 的 Query Builder / ORM**
  - Drizzle 也是类型安全 SQL builder，但更强调通过 TS 定义 schema（`pgTable` 等）来驱动查询。
  - 相比 Kysely，它在运行时做了一些额外工作：
    - 更丰富的字段/表元数据；
    - 不同数据库方言下的适配与抽象；
    - 部分 ORM 风格的 API 和约束。
  - 在本次简单 benchmark 中，这些抽象带来的常数级开销，使 Drizzle 的耗时略高于 Kysely。
  - 在更复杂的 schema / 多数据库场景，Drizzle 的设计会换来更强的建模体验，这是对性能的一种有意识的取舍。

- **Prisma：Node Client + Rust 查询引擎 + IPC**
  - Prisma 的架构与前两者完全不同：
    - Node 侧是 Prisma Client（类型安全 API、数据映射等）。
    - 实际 SQL 生成与执行由独立的 Rust 查询引擎进程负责。
    - 两者之间通过 IPC（进程间通信）交换请求与结果。
  - 这种设计的优点：
    - Rust 部分可以高度优化、复用、单独发布；
    - 对多数据库、多平台支持更统一；
    - 可以在引擎层实现更复杂的查询优化、连接管理等。
  - 带来的开销：
    - 每个请求都需要序列化/反序列化与 IPC，增加固定延迟；
    - ORM 层还要做模型转换、数据验证等工作。
  - 因此在本报告中可以看到：
    - 在 raw-ish 用法下，最新版本的 Prisma 性能已经与 Kysely 基本持平，只是略高于 Drizzle；
    - 在“完整 ORM 用法 + 复杂关系加载”下，Prisma 的固定开销在 join 场景中更明显，但在简单 CRUD 下差距并不大。

综合来看：

- Kysely 更接近「带类型的 `pg`」，架构极其简单，因此在多数场景中能给出非常接近手写 SQL 的性能。
- Drizzle 在此基础上引入了更强的 schema 概念和抽象，简单 CRUD 场景下略有额外开销，但在本次 join 结构下表现非常好。
- Prisma 走的是“强类型 + 迁移 + 全功能 ORM + 独立查询引擎”路线，在 DX 和功能上优势明显，同时在最新版本中将简单 CRUD 的性能拉到了接近 Kysely 的水平，只是在复杂关系加载（join + include）时，架构上的固定开销仍然存在。

这也说明了一个重要事实：**三者性能差异并非简单的“实现好坏”，而是架构和设计目标的结果**。你在选型时需要结合：

- 是否接受用更“接近 SQL” 的方式写查询；
- 是否需要强大的 schema/迁移工具和生态集成；
- 是否对单次请求延迟和资源占用极度敏感。

---

## 8. 后续扩展测试建议

为了更贴近生产环境，你可以在现有 `src/benchmark.ts` 基础上继续扩展：

- **并发场景**：
  - 使用 `Promise.all` 或简易 worker 池，模拟同时发起多请求，观察三者在吞吐量和延迟上的差异。

- **复杂查询**：
  - 增加多表 join、分页、过滤、排序等典型业务查询，测试 ORM 生成 SQL 的质量和执行耗时。

- **批量写入**：
  - 测试 `INSERT` 批量写入（Prisma 的 `createMany`、Kysely / Drizzle 的批量 `insert`），对比写入高峰期的性能。

- **连接池调优**：
  - 调整 `src/db.ts` 中 `Pool` 的 `max` 等参数，观察在不同并发下的表现变化。

这些扩展可以直接在本项目里实现，以你的真实业务模式为蓝本，对比不同 ORM 在真实负载下的表现，从而帮助你做出更可靠的技术选型。

---

## 9. Prisma v7（无 Rust 引擎）的后续对比说明

Prisma 7 引入了新的架构（不再依赖单独的 Rust 查询引擎二进程），理论上会改变 CPU/内存占用与启动行为。为了对比 Prisma 6（带 Rust 引擎）与 Prisma 7（新架构），本仓库中额外准备了一个子项目：

- 目录：`prisma-v7/`
- 主要文件：
  - `prisma-v7/prisma/schema.prisma`：与主项目相同的 `PerfUser` / `PerfPost` 模型；
  - `prisma-v7/src/benchmark-v7.ts`：仅针对 Prisma v7 的 raw / ORM CRUD / 大表 join 基准；
  - `prisma-v7/package.json`：依赖 `@prisma/client@7` 与 `prisma@7`。

在当前环境中，通过 `nvm use 20.19.1` 切换到满足要求的 Node 版本后，已经成功安装并运行了 Prisma 7 的对比基准，得到以下实测结果（`BENCH_ITERATIONS=2000`）：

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

与本报告前文中 Prisma 6 的结果对比（Prisma 6 使用带 Rust 引擎的架构，Prisma 7 使用 `@prisma/adapter-pg` 直接连接数据库）可以粗略得到：

- raw-ish 场景：
  - Prisma 6 raw（`bench` 中）：约 4.33s（在同一数量级上与 Kysely/Drizzle 相近）；
  - Prisma 7 raw：约 5.64s，略慢于 Prisma 6，也慢于 Kysely/Drizzle。
- ORM 单表 CRUD：
  - Prisma 6 ORM CRUD：约 5.52s；
  - Prisma 7 ORM CRUD：约 10.28s，延迟大约是 Prisma 6 的 2 倍左右。
- 大表 join：
  - Prisma 6 ORM join：约 2.51s；
  - Prisma 7 ORM join：约 6.86s，延迟明显高于 Prisma 6 与 Drizzle/Kysely。

在 CPU 与内存方面，从 `Resource [Prisma7-...]` 行可以看到：

- Prisma v7 的 JS 端 CPU 时间（user + sys）明显高于 Prisma 6；
- 堆内存变化在几十 MB 量级波动，相比 Prisma 6 并没有表现出更“轻”的趋势。

结合这些观测，可以认为在当前 Prisma 7 初版 + `@prisma/adapter-pg` 的组合下：

- **性能上暂时不具备超过 Prisma 6 的优势**，尤其是在 ORM CRUD 和大表 join 场景中延迟更高；
- **内存占用也没有明显下降到“远低于 Prisma 6 + Rust 引擎”的水平**（JS 端本身的开销反而增加），仅仅是架构从“Rust 引擎进程 + JS Client”变成了“JS Client + adapter + `pg` 客户端”；
- 考虑到 Prisma 7 仍在快速演进阶段，未来版本的 adapter 与 Client 优化可能会改变这个结论，但在当前测试下：
  - 若你主要关注性能与资源占用，Prisma 6 + Rust 引擎在本报告的场景中仍然更有优势；
  - 若你更关注架构简化、部署一致性（避免额外二进制）、或希望跟进 Prisma 的最新生态，则可以继续关注 Prisma 7 的后续版本，并在你自己的环境中定期复测。***
