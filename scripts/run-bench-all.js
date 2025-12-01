const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

const toSafeNumber = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

const iterations = toSafeNumber(process.env.BENCH_ITERATIONS, 2000);
const concurrency = toSafeNumber(process.env.BENCH_CONCURRENCY, 1);

const timestamp = new Date()
  .toISOString()
  .replace(/[-:]/g, "")
  .replace(/\..+/, "");
const logDir = path.join(__dirname, "..", "reports");
const logPath = path.join(logDir, `bench-${timestamp}.log`);
const reportPath = path.join(logDir, `bench-${timestamp}.md`);

fs.mkdirSync(logDir, { recursive: true });
const logStream = fs.createWriteStream(logPath, { flags: "a" });

const log = (line = "") => {
  console.log(line);
  logStream.write(line + "\n");
};

async function runStep(label, cmd, args, options = {}) {
  log(`=== ${label} ===`);

  return new Promise((resolve, reject) => {
    let stdout = "";
    let stderr = "";

    const child = spawn(cmd, args, {
      cwd: path.join(__dirname, ".."),
      env: { ...process.env, ...options.env },
      stdio: ["inherit", "pipe", "pipe"]
    });

    child.stdout.on("data", (data) => {
      const text = data.toString();
      process.stdout.write(data);
      stdout += text;
      logStream.write(text);
    });

    child.stderr.on("data", (data) => {
      const text = data.toString();
      process.stderr.write(data);
      stderr += text;
      logStream.write(text);
    });

    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`${label} exited with code ${code}`));
      } else {
        resolve({ stdout, stderr });
      }
    });
  });
}

const toNumber = (text) => {
  const num = Number(String(text ?? "").replace(/,/g, "").trim());
  return Number.isFinite(num) ? num : undefined;
};

const parseRawBench = (output) => ({
  drizzle: toNumber(/Drizzle:\s*([\d.]+)/i.exec(output)?.[1]),
  kysely: toNumber(/Kysely\s*:?\s*([\d.]+)/i.exec(output)?.[1]),
  prisma: toNumber(/Prisma\s*:?\s*([\d.]+)/i.exec(output)?.[1])
});

const parseBenchOrm = (output) => {
  const pick = (label) =>
    toNumber(new RegExp(`${label}\\s*:?\\s*([\\d.]+)`, "i").exec(output)?.[1]);

  return {
    crud: {
      drizzle: pick("Drizzle ORM"),
      kysely: pick("Kysely ORM"),
      prisma: pick("Prisma ORM")
    },
    join: {
      drizzle: pick("Drizzle ORM join"),
      kysely: pick("Kysely ORM join"),
      prisma: pick("Prisma ORM join")
    }
  };
};

const parsePrismaV7 = (output) => {
  const pick = (label) =>
    toNumber(new RegExp(`${label}\\s*:?\\s*([\\d.]+)`, "i").exec(output)?.[1]);
  return {
    raw: pick("Prisma v7 raw"),
    ormCrud: pick("Prisma v7 ORM CRUD"),
    ormJoin: pick("Prisma v7 ORM join")
  };
};

const parseResources = (output) => {
  const results = {};
  const regex =
    /Resource\s+\[(.+?)\]:\s*cpuUser=([\d.-]+)ms\s*cpuSys=([\d.-]+)ms\s*heapDelta=([\d.-]+)MB/g;
  let m;
  while ((m = regex.exec(output)) !== null) {
    const [, label, cpuUser, cpuSys, heapDelta] = m;
    results[label.trim()] = {
      cpuUser: toNumber(cpuUser),
      cpuSys: toNumber(cpuSys),
      heapDelta: toNumber(heapDelta)
    };
  }
  return results;
};

const formatMs = (ms) => (ms === undefined ? "—" : Number(ms).toFixed(2));
const formatMaybe = (val, suffix = "") =>
  val === undefined ? "—" : `${Number(val).toFixed(2)}${suffix}`;

function buildRawTables(rawRoot, rawV7) {
  const rows = [
    { label: "Drizzle", ms: rawRoot.drizzle },
    { label: "Kysely", ms: rawRoot.kysely },
    { label: "Prisma v6", ms: rawRoot.prisma },
    { label: "Prisma v7", ms: rawV7.raw }
  ];

  const base = rawRoot.kysely;

  const totalTable = [
    "#### 4.1.1 总耗时对比（毫秒）",
    "",
    "| ORM | 总耗时（ms） | 相对 Kysely 倍数（约） |",
    "|-----------|-------------:|-----------------------:|",
    ...rows.map((row) => {
      const ratio =
        row.ms !== undefined && base !== undefined
          ? (row.ms / base).toFixed(2)
          : "—";
      return `| ${row.label} | ${formatMs(row.ms)} | ${ratio} |`;
    })
  ];

  const perSqlTable = [
    "#### 4.1.2 单次 SQL 操作平均耗时（估算）",
    "",
    "- 每个循环包含 **1 次 INSERT + 1 次 SELECT**，共 **2 次 SQL 操作**",
    `- 每个 ORM 共执行约 **${iterations * 2} 次 SQL** 操作（\`ITERATIONS=${iterations}\`）`,
    "",
    "| ORM | 总耗时（ms） | 约每次 SQL 耗时（ms） |",
    "|-----------|-------------:|----------------------:|",
    ...rows.map((row) => {
      const avg =
        row.ms !== undefined && Number.isFinite(iterations) && iterations > 0
          ? `≈ ${(row.ms / (iterations * 2)).toFixed(2)}`
          : "—";
      return `| ${row.label} | ${formatMs(row.ms)} | ${avg} |`;
    })
  ];

  return [...totalTable, "", ...perSqlTable, ""].join("\n");
}

function buildOrmCrudTables(ormRoot, ormV7) {
  const rows = [
    { label: "Drizzle ORM", ms: ormRoot.crud.drizzle },
    { label: "Kysely ORM", ms: ormRoot.crud.kysely },
    { label: "Prisma v6 ORM", ms: ormRoot.crud.prisma },
    { label: "Prisma v7 ORM", ms: ormV7.ormCrud }
  ];
  const base = ormRoot.crud.kysely;

  const totalTable = [
    "#### 4.2.1 单表 CRUD 总耗时对比（毫秒）",
    "",
    "| ORM           | 总耗时（ms） | 相对 Kysely 倍数（约） |",
    "|---------------|-------------:|-----------------------:|",
    ...rows.map((row) => {
      const ratio =
        row.ms !== undefined && base !== undefined
          ? (row.ms / base).toFixed(2)
          : "—";
      return `| ${row.label} | ${formatMs(row.ms)}  | ${ratio} |`;
    })
  ];

  const perSqlTable = [
    "#### 4.2.2 单表 CRUD 单次 SQL 平均耗时（估算）",
    "",
    `同样，每个 ORM 共执行约 ${iterations * 2} 次 SQL 操作（\`ITERATIONS=${iterations}\`）：`,
    "",
    "| ORM           | 总耗时（ms） | 约每次 SQL 耗时（ms） |",
    "|---------------|-------------:|----------------------:|",
    ...rows.map((row) => {
      const avg =
        row.ms !== undefined && iterations > 0
          ? `≈ ${(row.ms / (iterations * 2)).toFixed(2)}`
          : "—";
      return `| ${row.label} | ${formatMs(row.ms)}  | ${avg} |`;
    })
  ];

  return [...totalTable, "", ...perSqlTable, ""].join("\n");
}

function buildOrmJoinTables(ormRoot, ormV7) {
  const rows = [
    { label: "Drizzle ORM join", ms: ormRoot.join.drizzle },
    { label: "Kysely ORM join", ms: ormRoot.join.kysely },
    { label: "Prisma v6 ORM join", ms: ormRoot.join.prisma },
    { label: "Prisma v7 ORM join", ms: ormV7.ormJoin }
  ];
  const base = ormRoot.join.kysely;

  const totalTable = [
    "#### 4.2.3 大表关联 join 总耗时对比（毫秒）",
    "",
    "| ORM                 | 总耗时（ms） | 相对 Kysely 倍数（约） |",
    "|---------------------|-------------:|-----------------------:|",
    ...rows.map((row) => {
      const ratio =
        row.ms !== undefined && base !== undefined
          ? (row.ms / base).toFixed(2)
          : "—";
      return `| ${row.label} | ${formatMs(row.ms)}  | ${ratio} |`;
    })
  ];

  const perSqlTable = [
    "#### 4.2.4 大表关联 join 单次 SQL 平均耗时（估算）",
    "",
    `在大表关联场景下，每个 ORM 共执行约 ${iterations} 次 join 查询。`,
    "",
    "| ORM                 | 总耗时（ms） | 约每次 SQL 耗时（ms） |",
    "|---------------------|-------------:|----------------------:|",
    ...rows.map((row) => {
      const avg =
        row.ms !== undefined && iterations > 0
          ? `≈ ${(row.ms / iterations).toFixed(2)}`
          : "—";
      return `| ${row.label} | ${formatMs(row.ms)}  | ${avg} |`;
    })
  ];

  return [...totalTable, "", ...perSqlTable, ""].join("\n");
}

function buildResourceSection(rawRes, ormRes, v7Res) {
  const fmt = (label, key) => {
    const r = rawRes[key];
    return r
      ? `  - ${label}：user ≈ ${formatMaybe(r.cpuUser, "ms")}，sys ≈ ${formatMaybe(
          r.cpuSys,
          "ms"
        )}，堆变化 ≈ ${formatMaybe(r.heapDelta, "MB")}`
      : null;
  };

  const fmtOrm = (label, key) => {
    const r = ormRes[key];
    return r
      ? `  - ${label}：user ≈ ${formatMaybe(r.cpuUser, "ms")}，sys ≈ ${formatMaybe(
          r.cpuSys,
          "ms"
        )}，堆变化 ≈ ${formatMaybe(r.heapDelta, "MB")}`
      : null;
  };

  const lines = [
    "### 4.3 运行时资源（CPU / 内存）观测",
    "",
    "- raw-ish 场景（`npm run bench`）",
    ...["Drizzle-raw", "Kysely-raw", "Prisma-raw"]
      .map((k) => fmt(k, k))
      .filter(Boolean),
    "",
    "- ORM 场景（`npm run bench:orm`）",
    ...[
      ["Drizzle-orm-crud", "单表 CRUD - Drizzle"],
      ["Kysely-orm-crud", "单表 CRUD - Kysely"],
      ["Prisma-orm-crud", "单表 CRUD - Prisma v6"],
      ["Drizzle-orm-join", "大表 join - Drizzle"],
      ["Kysely-orm-join", "大表 join - Kysely"],
      ["Prisma-orm-join", "大表 join - Prisma v6"]
    ]
      .map(([key, label]) => fmtOrm(label, key))
      .filter(Boolean),
    "",
    "- Prisma v7 资源观测",
    ...[
      ["Prisma7-raw", "Prisma v7 raw"],
      ["Prisma7-orm-crud", "Prisma v7 ORM CRUD"],
      ["Prisma7-orm-join", "Prisma v7 ORM join"]
    ]
      .map(([key, label]) => {
        const r = v7Res[key];
        return r
          ? `  - ${label}：user ≈ ${formatMaybe(
              r.cpuUser,
              "ms"
            )}，sys ≈ ${formatMaybe(r.cpuSys, "ms")}，堆变化 ≈ ${formatMaybe(
              r.heapDelta,
              "MB"
            )}`
          : null;
      })
      .filter(Boolean)
  ];

  return lines.join("\n");
}

async function main() {
  log(`Benchmark started at ${new Date().toISOString()}`);
  log(
    `Using BENCH_ITERATIONS=${iterations} BENCH_CONCURRENCY=${concurrency}`
  );
  log();

  const benchEnv = {
    ...process.env,
    BENCH_ITERATIONS: String(iterations),
    BENCH_CONCURRENCY: String(concurrency)
  };

  const prismaV7 = await runStep("Prisma v7", "npm", [
    "--prefix",
    path.join(__dirname, "..", "prisma-v7"),
    "run",
    "bench:v7"
  ], { env: benchEnv });

  const benchRaw = await runStep("bench (raw)", "npm", ["run", "bench"], {
    env: benchEnv
  });
  const benchOrm = await runStep("bench:orm", "npm", ["run", "bench:orm"], {
    env: benchEnv
  });

  const rawRoot = parseRawBench(benchRaw.stdout);
  const ormRoot = parseBenchOrm(benchOrm.stdout);
  const rawV7 = parsePrismaV7(prismaV7.stdout);
  const resourcesRaw = parseResources(benchRaw.stdout);
  const resourcesOrm = parseResources(benchOrm.stdout);
  const resourcesV7 = parseResources(prismaV7.stdout);

  const section41 = [
    "### 4.1 第一组：原始基准（Prisma 使用 `$queryRawUnsafe`）",
    "",
    buildRawTables(rawRoot, rawV7)
  ].join("\n");

  const section42 = [
    "### 4.2 第二组：ORM 调用基准（全部使用 ORM API）",
    "",
    buildOrmCrudTables(ormRoot, rawV7),
    buildOrmJoinTables(ormRoot, rawV7)
  ].join("\n");

  const section43 = buildResourceSection(
    resourcesRaw,
    resourcesOrm,
    resourcesV7
  );

  const markdown = [section41, section42, section43, ""].join("\n");

  fs.writeFileSync(reportPath, `${markdown}\n`);
  log();
  log(markdown);
  log(`原始日志: ${path.relative(process.cwd(), logPath)}`);
  log(`Markdown 报告: ${path.relative(process.cwd(), reportPath)}`);
  log(`\nBenchmark finished.`);
}

main()
  .catch((err) => {
    console.error(`\nBenchmark orchestrator failed: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => {
    logStream.end();
  });
