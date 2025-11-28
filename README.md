## ORM 性能对比 Demo（Drizzle / Kysely / Prisma）

这个 demo 项目用 Node.js + TypeScript + Postgres，分别演示了：

- Drizzle ORM（`src/drizzle-demo.ts`）
- Kysely（`src/kysely-demo.ts`）
- Prisma ORM（`src/prisma-demo.ts`）
- 简单基准测试脚本（`src/benchmark.ts`）

> 重要：请在**单独的新数据库**里运行本项目，比如 `orm_perf_demo`，避免影响你现有业务数据。示例不会修改数据库权限，只会在指定数据库里创建自己的测试表。

### 1. 环境准备

1. 确保本地 Postgres 运行在 `localhost:5432`，用户名/密码都是 `prisma`（可以按需调整）。
2. 创建一个新的数据库（推荐名称）：

```bash
createdb orm_perf_demo -U prisma
```

3. 在项目目录安装依赖：

```bash
cd orm-perf-demo
npm install
```

4. 复制 `.env` 模板并按需修改：

```bash
cp .env.example .env
```

默认连接串是：

```bash
DATABASE_URL=postgresql://prisma:prisma@localhost:5432/orm_perf_demo
```

### 2. 各 ORM 最小示例

- Drizzle：

```bash
npm run start:drizzle
```

- Kysely：

```bash
npm run start:kysely
```

- Prisma：

首次需要生成客户端并执行迁移（最小模型见 `prisma/schema.prisma`）：

```bash
npm exec prisma generate
npm exec prisma migrate dev --name init
```

然后运行示例：

```bash
npm run start:prisma
```

### 3. 基准测试脚本

`src/benchmark.ts` 做的事情是：对每个 ORM 分别执行一批「插入一条记录 + 立刻按主键查询回来」的操作，默认循环次数为 5000 次（可通过环境变量调整）：

```bash
BENCH_ITERATIONS=5000 npm run bench
```

输出形如：

```text
Running benchmarks with ITERATIONS=5000 ...

Benchmark results (lower is better, ms):
Drizzle: xxxx.xx ms
Kysely : xxxx.xx ms
Prisma : xxxx.xx ms
```

注意：这个脚本为了保证简单、可控：

- 每个 ORM 都使用独立的测试表（前缀 `perf_demo_...`），避免影响你业务中的表。
- 不做复杂关系或分页，只测试「简单写 + 读」的典型往返性能。
- 没有刻意优化批量插入/连接池等高级用法，目的是对比不同 ORM 的基础开销。

### 4. 性能与资源开销对比（理论 + 预期）

以下对比基于各项目官方文档与社区经验，是**趋势级别的预期**，具体数值建议以你本机跑出的 benchmark 为准。

- **Drizzle ORM**
  - 查询性能：通常非常接近直接使用 `pg` 驱动（在简单 CRUD 场景下，额外开销通常在几个百分点级别）。
  - 资源占用：运行时代码量小，没有额外的进程或复杂状态管理，内存占用相对最小。
  - 结论：在本 demo 这种简单读写场景里，预期是三者中最轻量、最接近“原生 SQL”的一档。

- **Kysely**
  - 查询性能：同样以类型安全 SQL builder 为主，额外抽象层很薄，性能也通常接近原生驱动。
  - 资源占用：和 Drizzle 类似，没有独立查询引擎或 ORM session，内存/CPU 额外开销有限。
  - 结论：预期表现和 Drizzle 接近，具体快慢可能与你的查询写法、TS 编译配置等细节有关。

- **Prisma ORM**
  - 查询性能：通过 Rust 写的查询引擎处理 SQL 生成和执行，相比老一代 Prisma1 和传统 JS ORM 已经非常快。实际场景中，常见的单行 CRUD 请求延迟通常只比手写 SQL 慢一小截。
  - 资源占用：引入了独立的查询引擎二进制和序列化层，内存占用和启动开销会比 Drizzle / Kysely 略高。
  - 结论：在绝对性能上，通常略慢于 Drizzle/Kysely 这类“薄抽象层”，但在复杂 schema、关系查询和类型推断上提供更强的开发体验。

综合来说，在类似本 demo 这种「简单插入 + 查询」的高频场景下，你可以预期：

- Drizzle / Kysely：通常是最贴近原生 SQL 的一档，单位时间内可执行的请求数略高，内存占用也更小；
- Prisma：性能也足够好，但在极端追求极致性能的场景下，可能会比前两者多出一层小的开销。

要获得与你生产环境最接近的结论，建议：

1. 在你的实际机器上跑 `npm run bench`，观察三者在同样迭代次数下的耗时；
2. 然后根据你的业务模式（读多写少？复杂关联查询？大表分页？）定制更符合真实负载的基准脚本，再对比。

