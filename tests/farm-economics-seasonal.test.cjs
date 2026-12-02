const assert = require("node:assert/strict");
global.AsyncLocalStorage = require("node:async_hooks").AsyncLocalStorage;
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const sql = require("mssql");
const ts = require("typescript");

const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request.startsWith("@/")) request = path.join(process.cwd(), "src", request.slice(2));
  return resolve.call(this, request, parent, ...rest);
};
for (const extension of [".ts", ".tsx"]) {
  require.extensions[extension] = (module, filename) => {
    const source = fs.readFileSync(filename, "utf8");
    const result = ts.transpileModule(source, { compilerOptions: {
      target: ts.ScriptTarget.ES2017, module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
    } });
    module._compile(result.outputText, filename);
  };
}
let session;
let records = [];
let columns = { Pad_Producer: {} };
let calls = [];
let failure = false;
let cacheNow = 0;
const cacheEntries = new Map();
global.__incrementalCache = {
  async generateCacheKey(key) { return key; },
  async get(key, options) {
    const entry = cacheEntries.get(key);
    if (!entry) return null;
    return { value: entry.value, isStale: cacheNow - entry.time > options.revalidate * 1000 };
  },
  async set(key, value) { cacheEntries.set(key, { value, time: cacheNow }); },
};
const load = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "@/auth") return { auth: async () => session };
  if (request === "@/lib/db") return {
    __esModule: true, default: sql,
    getPool: async () => ({ request: () => {
      const inputs = {};
      return {
        input(name, type, value) { inputs[name] = value; return this; },
        async execute(name) {
          calls.push({ name, inputs });
          if (failure) throw new Error("database failure");
          return { recordset: Object.assign([...records], { columns }) };
        },
      };
    } }),
  };
  return load.call(this, request, parent, isMain);
};

const { NextRequest } = require("next/server");
const { GET } = require("../src/app/api/farm-economics/seasonal-summary/route");
const { fetchSeasonalSummary } = require("../src/lib/farm-economics/seasonal-client");
const { calculateSeasonalKPIs, calculateProductionKPIs, calculateStatusSummary } = require("../src/lib/utils/farm-economics");
const PerformanceIndicators = require("../src/components/farm-economics/PerformanceIndicators").default;
const { SeasonalReport } = require("../src/components/farm-economics/PerformanceIndicators");
const ProductionIndicators = require("../src/components/farm-economics/ProductionIndicators").default;
const { ProductionReport } = require("../src/components/farm-economics/ProductionIndicators");
const StatusPill = require("../src/components/data-tbl/StatusPill").default;

function row(owner, overrides = {}) {
  return {
    Season: 2025, Pad_Producer: owner, ProducerName: "Farm", PUC: "PUC",
    Orchard: "9", FruitCode: "AGN", FruitGroup: "Citrus", Cultivar: "Different",
    Age: 11, TreeCount: 100, U_Hectars: 2, Bins_Delivered: 10,
    Kg_Delivered: 20000, Actual_Ton: 20, "Actual ton/Ha": 10,
    "Actual kg/Tree": 200, "Target ton/Ha": 20, "Target Ton": 40,
    "Target kg/Tree": 400, "Difference Ton": -20, "Difference ton/Ha": -10,
    "Difference kg/Tree": -200, "% of Target": 0.5,
    Status: "Krities", Tree_Stages: "Bearing", ...overrides,
  };
}
async function request(query) {
  const response = await GET(new NextRequest(`http://localhost/api/farm-economics/seasonal-summary${query}`));
  return { status: response.status, headers: response.headers, body: await response.json() };
}

test("seasonal endpoint authenticates, scopes inputs and verifies returned ownership", async () => {
  calls = [];
  cacheEntries.clear();
  session = null;
  assert.equal((await request("?season=2025")).status, 401);
  session = { user: { userType: "Producer" } };
  assert.equal((await request("?season=2025")).status, 403);
  session = { user: { userType: "Other", clientNumber: "A" } };
  assert.equal((await request("?season=2025")).status, 403);
  session = { user: { userType: "Producer", clientNumber: "A" } };
  assert.equal((await request("?season=2025&producer=B")).status, 403);
  assert.equal((await request("?season=abc")).status, 400);
  assert.equal((await request(`?season=2025&producer=${"x".repeat(51)}`)).status, 400);
  assert.equal(calls.length, 0);
  records = [row("A")];
  const valid = await request("?season=2025");
  assert.equal(valid.status, 200);
  assert.equal(valid.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(calls.at(-1), { name: "dbo.stpBI_Orchard_Seasonal_Summary", inputs: { Season: 2025, ProducerFilter: "A" } });
  cacheEntries.clear();
  records = [row("B")];
  assert.equal((await request("?season=2025")).status, 500);
  records = [row("A", { Season: 2024 })];
  assert.equal((await request("?season=2025")).status, 500);
  columns = {};
  records = [];
  assert.equal((await request("?season=2025")).status, 503);
  columns = { Pad_Producer: {} };
  session = { user: { userType: "Admin" } };
  records = [row("B")];
  assert.equal((await request("?season=2025&producer=B")).status, 200);
  assert.equal(calls.at(-1).inputs.ProducerFilter, "B");
  assert.equal((await request("?season=2025")).status, 200);
  assert.equal(calls.at(-1).inputs.ProducerFilter, null);
  records = [row("B", { Season: 2026 })];
  assert.equal((await request("?season=2026")).status, 200);
  assert.equal(calls.at(-1).inputs.Season, 2026);
  cacheEntries.clear();
  records = [row("B", { "Target ton/Ha": null })];
  assert.equal((await request("?season=2025")).body[0]["Target ton/Ha"], null);
  cacheEntries.clear();
  records = [row("B", { "Target ton/Ha": "invalid" })];
  assert.equal((await request("?season=2025")).status, 500);
  failure = true;
  assert.equal((await request("?season=2025")).status, 500);
  failure = false;
});

test("seasonal cache isolates producers and seasons, revalidates, and never caches failures", async () => {
  cacheEntries.clear();
  cacheNow = 0;
  calls = [];
  session = { user: { userType: "Producer", clientNumber: "A" } };
  records = [row("A")];
  assert.equal((await request("?season=2025")).status, 200);
  assert.equal(calls.length, 1);
  records = [row("B")];
  assert.equal((await request("?season=2025")).body[0].Pad_Producer, "A");
  assert.equal(calls.length, 1);
  assert.equal((await request("?season=2025&producer=B")).status, 403);
  session = { user: { userType: "Producer", clientNumber: "B" } };
  assert.equal((await request("?season=2025")).body[0].Pad_Producer, "B");
  assert.equal(calls.length, 2);
  records = [row("B", { Season: 2026 })];
  assert.equal((await request("?season=2026")).body[0].Season, 2026);
  assert.equal(calls.length, 3);
  session = { user: { userType: "Admin" } };
  records = [row("A"), row("B")];
  assert.equal((await request("?season=2025")).body.length, 2);
  assert.equal(calls.length, 4);
  session = { user: { userType: "Producer", clientNumber: "A" } };
  assert.equal((await request("?season=2025")).body.length, 1);
  session = null;
  assert.equal((await request("?season=2025")).status, 401);
  assert.equal(calls.length, 4);
  assert.ok([...cacheEntries.values()].every((entry) => entry.value.revalidate === 3600));

  cacheNow = 3600001;
  session = { user: { userType: "Producer", clientNumber: "A" } };
  records = [row("A", { Actual_Ton: 35 })];
  assert.equal((await request("?season=2025")).body[0].Actual_Ton, 35);
  assert.equal(calls.length, 5);

  cacheEntries.clear();
  records = [row("B")];
  assert.equal((await request("?season=2025")).status, 500);
  records = [row("A")];
  assert.equal((await request("?season=2025")).status, 200);
  assert.equal(calls.length, 7);
  cacheEntries.clear();
  failure = true;
  assert.equal((await request("?season=2025")).status, 500);
  failure = false;
  assert.equal((await request("?season=2025")).status, 200);
  assert.equal(calls.length, 9);
});

test("seasonal aggregates use hectare-weighted ton/ha, include extra statuses and handle missing values", () => {
  const data = [
    row("A"),
    row("A", { Status: "Critical", U_Hectars: 8, Bins_Delivered: 2, Actual_Ton: 240, "Target Ton": 480, "Actual ton/Ha": 30, "Target ton/Ha": 60 }),
    row("A", { Status: "Geen Lewering", Actual_Ton: 0, "Target Ton": 0, "Actual ton/Ha": 0, "Target ton/Ha": 0 }),
  ];
  const kpis = calculateSeasonalKPIs(data);
  assert.equal(kpis.totalOrchards, 3);
  assert.equal(kpis.criticalOrchards, 2);
  assert.equal(kpis.totalHa, 12);
  assert.equal(kpis.totalBearingHa, 12);
  assert.equal(kpis.totalBinsDelivered, 22);
  assert.equal(kpis.avgTonHa, 260 / 12);
  assert.equal(kpis.avgTargetTonHa, 520 / 12);
  assert.equal(kpis.percentTarget, 50);
  assert.equal(calculateSeasonalKPIs([]).percentTarget, null);
  assert.equal(calculateSeasonalKPIs([row("A", { "Target Ton": 0 })]).percentTarget, 0);
  assert.equal(calculateSeasonalKPIs([row("A", { "Target Ton": null })]).percentTarget, null);
  const statuses = calculateStatusSummary(data);
  assert.equal(statuses.find((s) => s.status === "Critical").count, 2);
  assert.equal(statuses.find((s) => s.status === "No Delivery").count, 1);
  assert.equal(statuses.reduce((sum, s) => sum + s.count, 0), data.length);
  assert.equal(calculateStatusSummary([]).every((s) => s.percentage === 0), true);
  const unexpected = calculateStatusSummary([row("A", { Status: "New Status" })]);
  assert.equal(unexpected.find((s) => s.status === "New Status").count, 1);
  const noTarget = calculateStatusSummary([row("A", { Status: "No Target", Age: null })]);
  assert.match(noTarget.find((s) => s.status === "No Target").focus, /orchard age/);
});

test("orchard report uses fruit code, ratio percentage and shared status colors", () => {
  const html = renderToStaticMarkup(React.createElement(SeasonalReport, { data: [row("A", { "Target ton/Ha": 55.25 })] }));
  assert.match(html, /Orchard Performance Summary/);
  assert.match(html, /AGN/);
  assert.doesNotMatch(html, />Different</);
  assert.match(html, /50%/);
  assert.match(html, />55\.25</);
  assert.match(html, /bg-red-100 text-red-700/);
  assert.match(html, /sticky top-0/);
  assert.match(html, /even:bg-gray-50/);
  const missing = renderToStaticMarkup(React.createElement(SeasonalReport, { data: [row("A", { U_Hectars: null })] }));
  assert.match(missing, /Some data is missing/);
});

test("performance and production tables use the overview status labels and pills", () => {
  const statuses = [
    ["Jong Blok", "Young Orchard"],
    ["Geen Lewering", "No Delivery"],
    ["Krities", "Critical"],
    ["Onder Produksie", "Under Production"],
    ["Stabiel", "Stable"],
    ["Optimaal", "Optimal"],
    ["No Target", "No Target"],
  ];
  const data = statuses.map(([status], index) => row("A", { Orchard: String(index), Status: status }));
  const performance = renderToStaticMarkup(React.createElement(SeasonalReport, { data }))
    .split("Orchard Performance Summary")[1];
  const production = renderToStaticMarkup(React.createElement(ProductionReport, {
    current: { season: "2025", data }, history: [],
  })).split("Orchard-Specific Production Indicators")[1];
  for (const [raw, label] of statuses) {
    const pill = renderToStaticMarkup(React.createElement(StatusPill, { status: label }));
    assert.ok(performance.includes(pill), `performance: ${raw}`);
    assert.ok(production.includes(pill), `production: ${raw}`);
    if (raw !== label) {
      assert.ok(!performance.includes(`>${raw}</span>`));
      assert.ok(!production.includes(`>${raw}</span>`));
    }
  }
  assert.match(performance, /bg-orange-100 text-orange-800 ring-1 ring-inset ring-orange-300/);
  assert.match(performance, /bg-blue-100 text-blue-700">Stable<\/span>/);
  assert.match(production, /bg-blue-100 text-blue-700">Stable<\/span>/);
  const unknown = renderToStaticMarkup(React.createElement(StatusPill, { status: "New Status" }));
  assert.match(unknown, /bg-gray-100 text-gray-700/);
  assert.match(unknown, />New Status</);
  const prototypeKey = renderToStaticMarkup(React.createElement(StatusPill, { status: "constructor" }));
  assert.match(prototypeKey, /bg-gray-100 text-gray-700/);
  assert.match(prototypeKey, />constructor</);
});

test("performance tab exposes loading and options errors", () => {
  const props = { season: "", producer: "", optionsLoading: true, optionsError: null, onRetryOptions() {} };
  assert.match(renderToStaticMarkup(React.createElement(PerformanceIndicators, props)), /Loading farms and seasons/);
  assert.match(renderToStaticMarkup(React.createElement(PerformanceIndicators, { ...props, optionsLoading: false, optionsError: "Options unavailable" })), /Options unavailable/);
  const loading = renderToStaticMarkup(React.createElement(PerformanceIndicators, { ...props, season: "2025" }));
  assert.match(loading, /Loading performance indicators/);
  assert.match(loading, /animate-pulse/);
});

test("production KPIs count unique producer/PUC/orchards and aggregate all rows", () => {
  const data = [
    row("A"),
    row("A", { FruitCode: "OTHER", U_Hectars: 3, "Actual ton/Ha": 30, "Target ton/Ha": 40, Actual_Ton: 60, "Target Ton": 80 }),
    row("B", { PUC: "PUC", U_Hectars: 1, "Actual ton/Ha": 20, "Target ton/Ha": 30, Actual_Ton: 20, "Target Ton": 30 }),
    row("A", { PUC: "OTHER", U_Hectars: 4, "Actual ton/Ha": 40, "Target ton/Ha": 50, Actual_Ton: 40, "Target Ton": 50 }),
  ];
  assert.deepEqual(calculateProductionKPIs(data), {
    totalOrchards: 3, totalHa: 10, currentTonHa: 14, targetTonHa: 20,
    varianceTonHa: -6, percentTarget: 70,
    currentTons: 140, targetTons: 200, varianceTons: -60,
  });
  const missing = calculateProductionKPIs([row("A", { PUC: null, "Target Ton": null })]);
  assert.equal(missing.totalOrchards, null);
  assert.equal(missing.targetTons, null);
  assert.equal(missing.targetTonHa, null);
  assert.equal(missing.percentTarget, null);
  assert.equal(missing.varianceTons, null);
  assert.equal(calculateProductionKPIs([row("A", { "Target Ton": 0 })]).percentTarget, null);
  assert.equal(calculateProductionKPIs([row("A", { U_Hectars: 0 })]).currentTonHa, null);
  assert.equal(calculateProductionKPIs([row("A", { U_Hectars: null })]).targetTonHa, null);
  assert.equal(calculateProductionKPIs([row("A", { Actual_Ton: null })]).varianceTonHa, null);
  assert.throws(() => calculateProductionKPIs([row("A", { Actual_Ton: NaN })]), /Invalid numeric field/);
});

test("production report displays yearly and orchard metrics with missing values and statuses", () => {
  const current = { season: "2026", data: [row("A", { Season: 2026, "Target ton/Ha": 55.25 }), row("A", {
    Season: 2026, Orchard: "10", Cultivar: "Young cultivar", Status: "Jong Blok",
    "Actual ton/Ha": 30, "Target ton/Ha": 20, Actual_Ton: 30, "Target Ton": 20,
  })] };
  const history = [current, { season: "2025", data: [row("A", { "Target Ton": null })] }, { season: "2024", data: [] }, { season: "2023", data: [] }];
  const html = renderToStaticMarkup(React.createElement(ProductionReport, { current, history }));
  assert.match(html, /Key Production Indicators/);
  assert.match(html, /Production Over the Last 4 Years/);
  assert.match(html, /Orchard-Specific Production Indicators/);
  assert.match(html, /Different/);
  assert.match(html, /50%/);
  assert.match(html, />55\.25</);
  assert.match(html, /text-red-700">-10\.00/);
  assert.match(html, /text-gray-900">10\.00/);
  assert.match(html, /bg-red-100 text-red-700/);
  assert.match(html, /bg-blue-100 text-blue-700/);
  assert.match(html, /sticky top-0/);
  assert.match(html, /even:bg-gray-50/);
  assert.match(html, /A dash indicates missing or undefined data/);
  const yearly = html.split("Production Over the Last 4 Years")[1].split("Orchard-Specific Production Indicators")[0];
  assert.ok(yearly.indexOf(">2026<") < yearly.indexOf(">2025<"));
  assert.ok(yearly.indexOf(">2025<") < yearly.indexOf(">2024<"));
  assert.ok(yearly.indexOf(">2024<") < yearly.indexOf(">2023<"));
});

test("production tab exposes loading and options errors", () => {
  const props = { season: "", producer: "", seasons: [], optionsLoading: true, optionsError: null, onRetryOptions() {} };
  assert.match(renderToStaticMarkup(React.createElement(ProductionIndicators, props)), /Loading farms and seasons/);
  assert.match(renderToStaticMarkup(React.createElement(ProductionIndicators, { ...props, optionsLoading: false, optionsError: "Options unavailable" })), /Options unavailable/);
  const loading = renderToStaticMarkup(React.createElement(ProductionIndicators, { ...props, season: "2026", seasons: ["2026"] }));
  assert.match(loading, /Loading production indicators/);
  assert.match(loading, /animate-pulse/);
});

test("seasonal client scopes requests and surfaces API failures", async () => {
  const originalFetch = global.fetch;
  const requests = [];
  try {
    global.fetch = async (url, options) => {
      requests.push({ url, options });
      return Response.json([row("A", { Season: 2026 })]);
    };
    const controller = new AbortController();
    const data = await fetchSeasonalSummary("2026", "A", controller.signal);
    assert.equal(data[0].Season, 2026);
    assert.equal(requests[0].url, "/api/farm-economics/seasonal-summary?season=2026&producer=A");
    assert.equal(requests[0].options.signal, controller.signal);
    global.fetch = async () => Response.json({ error: "Season unavailable" }, { status: 500 });
    await assert.rejects(fetchSeasonalSummary("2025", "", controller.signal), /Season unavailable/);
  } finally {
    global.fetch = originalFetch;
  }
});
