# Repository Guidelines

## Project Structure & Module Organization

- `src/`: TypeScript sources for ORM demos and benchmarks (e.g. `drizzle-demo.ts`, `benchmark.ts`, `benchmark-orm.ts`).
- `prisma/`: Prisma schema for the main project; run migrations with `prisma migrate`.
- `prisma-v7/`: Separate Prisma v7 comparison project with its own `package.json`.
- `dist/`: Compiled JavaScript output; do not edit files here directly.

## Build, Benchmarks & Development Commands

- `npm install` – install dependencies.
- `npm run build` – compile TypeScript using `tsconfig.json` into `dist/`.
- `npm run start:drizzle|start:kysely|start:prisma` – run minimal ORM examples against the configured Postgres.
- `npm run bench` – run the main benchmark in `src/benchmark.ts`.
- `npm run bench:orm` – run ORM-focused benchmarks in `src/benchmark-orm.ts`.

## Coding Style & Naming Conventions

- Use TypeScript with 2-space indentation, double quotes, and semicolons; follow patterns in `src/benchmark.ts`.
- Prefer `camelCase` for variables/functions and `PascalCase` for types/classes; use descriptive filenames like `kysely-demo.ts`.
- Keep benchmark logic simple and comparable across ORMs; avoid ORM-specific micro-optimizations that bias results.

## Testing Guidelines

- No dedicated test framework is configured; validate changes via `npm run bench` and the `start:*` scripts.
- If you introduce tests, place them under `src/` or a new `tests/` folder and name files clearly (e.g. `benchmark.prisma.spec.ts`).
- Ensure new code runs with the default `.env` (notably `DATABASE_URL`, `BENCH_ITERATIONS`, `BENCH_CONCURRENCY`) and does not require extra secrets.

## Commit & Pull Request Guidelines

- Use short, imperative commit messages (e.g. `add prisma v7 benchmark`, `tune drizzle benchmark params`).
- In pull requests, explain what changed, which commands you ran (e.g. `npm run bench`), and how the change affects benchmark comparability.
- Update `README.md` and related docs when you adjust setup, environment variables, or Prisma schemas.

## Agent-Specific Instructions

- Prefer minimal, focused patches that preserve existing style and structure.
- Avoid introducing new runtime dependencies unless clearly justified for benchmarking or ORM coverage.
- Keep this file updated when adding new scripts, entrypoints, or subprojects so future contributors and agents stay aligned.

