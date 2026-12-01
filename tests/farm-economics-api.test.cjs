const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const sql = require("mssql");
const ts = require("typescript");

const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (request.startsWith("@/")) request = path.join(process.cwd(), "src", request.slice(2));
  return originalResolve.call(this, request, parent, ...rest);
};
for (const extension of [".ts", ".tsx"]) {
  require.extensions[extension] = (module, filename) => {
    const source = fs.readFileSync(filename, "utf8");
    const result = ts.transpileModule(source, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2017,
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    });
    module._compile(result.outputText, filename);
  };
}

let session;
let records = [];
let currentSchema = true;
let executions = 0;
let calls = [];
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "@/auth") return { auth: async () => session };
  if (request === "@/lib/db") {
    return {
      __esModule: true,
      default: sql,
      getPool: async () => ({
        request: () => {
          const inputs = {};
          return {
            input(name, type, value) { inputs[name] = value; return this; },
            async execute(name) {
              executions++;
              calls.push({ name, inputs });
              const columns = currentSchema
                ? { ProjectionCandidates: {}, HasUnmatchedDelivery: {}, HasProducerConflict: {} }
                : {};
              return { recordset: Object.assign([...records], { columns }) };
            },
          };
        },
      }),
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const { NextRequest } = require("next/server");
const { GET } = require("../src/app/api/farm-economics/route");
const DataTblFilters = require("../src/components/data-tbl/DataTblFilters").default;
const DataTblTable = require("../src/components/data-tbl/DataTblTable").default;
const { groupByMatchKey, seasonalStatus } = require("../src/lib/utils/farm-economics");

function row(owner, orchard, overrides = {}) {
  return {
    Match_Key: `2025-${owner}-p-${orchard}`,
    Season: "2025",
    Pad_Producer: owner,
    ProducerName: `Farm ${owner}`,
    PUC: "p",
    Orchard: orchard,
    FruitGroup: "Citrus",
    Cultivar: "AGN",
    BIGStatus: "No",
    Age: 10,
    U_Hectars: 2,
    Actual_Ton_Delivered: 20,
    "Actual ton/Ha": 10,
    "Target ton/Ha": 20,
    "% of Target": 0.5,
    Status: "Krities",
    ProjectionCandidates: 1,
    HasUnmatchedDelivery: 0,
    HasProducerConflict: 0,
    ...overrides,
  };
}

async function request(query) {
  const response = await GET(new NextRequest(`http://localhost/api/farm-economics${query}`));
  return { status: response.status, body: await response.json() };
}

test("farm economics enforces producer scope and the reviewed SQL contract", async () => {
  records = [row("A", "1"), row("B", "2", { ProjectionCandidates: 2, HasUnmatchedDelivery: 1 })];
  session = null;
  assert.equal((await request("?season=2025")).status, 401);
  assert.equal(executions, 0);

  session = { user: { userType: "Producer", clientNumber: "" } };
  assert.equal((await request("?season=2025")).status, 403);
  session = { user: { userType: "Producer", clientNumber: "A" } };
  currentSchema = false;
  assert.equal((await request("?season=2025")).status, 503);
  currentSchema = true;

  const options = await request("?options=1");
  assert.deepEqual(options.body.producers.map((producer) => producer.value), ["A"]);
  assert.deepEqual((await request("?season=2025&producer=B")).body.data, []);

  const result = await request("?season=2025&producer=A&puc=p");
  assert.equal(result.body.data.length, 1);
  assert.equal(result.body.data[0].pctTarget, 50);
  assert.equal(result.body.data[0].status, "Critical");
  assert.equal((await request("?season=2027")).status, 400);

  session = { user: { userType: "Admin" } };
  const admin = await request("?season=2025&fruitGroup=Citrus");
  assert.equal(admin.body.data.length, 2);
  assert.equal(admin.body.warnings.length, 2);
  records[0].HasProducerConflict = 1;
  assert.equal((await request("?season=2025")).status, 500);
});

test("overview API maps all SQL statuses to shared English labels", async () => {
  session = { user: { userType: "Admin" } };
  const pairs = [
    ["Jong Blok", "Young Orchard"], ["Geen Lewering", "No Delivery"],
    ["Krities", "Critical"], ["Onder Produksie", "Under Production"],
    ["Stabiel", "Stable"], ["Optimaal", "Optimal"], ["No Target", "No Target"],
  ];
  records = pairs.map(([status], index) => row("A", String(index), { Status: status }));
  const result = await request("?season=2025");
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.data.map((item) => item.status), pairs.map(([, label]) => label));
  records = [row("A", "1", { Status: "Unexpected" })];
  assert.equal((await request("?season=2025")).status, 500);
});

test("2026 appears in authorized options and is accepted by the report and season filter", async () => {
  session = { user: { userType: "Producer", clientNumber: "A" } };
  records = [
    row("A", "1"),
    row("A", "2", { Season: "2026", Match_Key: "2026-A-p-2" }),
    row("B", "3", { Season: "2026", Match_Key: "2026-B-p-3" }),
    row("A", "4", { Season: "2027", Match_Key: "2027-A-p-4" }),
  ];
  const options = await request("?options=1");
  assert.equal(options.status, 200);
  assert.deepEqual(options.body.seasons, ["2026", "2025"]);
  assert.deepEqual(options.body.contexts, [
    { producer: "A", season: "2025" },
    { producer: "A", season: "2026" },
  ]);
  assert.equal(calls.at(-1).inputs.SeasonFrom, 2023);

  const result = await request("?season=2026");
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.data.map((item) => item.id), ["2026-A-p-2"]);
  assert.deepEqual(calls.at(-1), {
    name: "dbo.stpBI_Orchard_Projection_vs_Delivery",
    inputs: { SeasonFrom: 2026 },
  });

  const html = renderToStaticMarkup(React.createElement(DataTblFilters, {
    values: { producer: "A", season: "2026", puc: "", fruitGroup: "", bigStatus: "" },
    producers: options.body.producers, seasons: options.body.seasons,
    pucs: [], fruitGroups: [], bigStatuses: [], disabled: false, onChange() {},
  }));
  assert.match(html, /<option value="2026" selected="">2026<\/option>/);
});

test("delivery rows sharing an orchard key render with distinct React keys", async () => {
  session = { user: { userType: "Admin" } };
  records = [row("A", "1"), row("A", "1", { Actual_Ton_Delivered: 30 }), row("A", "1")];
  const result = await request("?season=2025");
  assert.equal(result.body.data.length, 3);
  const component = DataTblTable({ data: result.body.data });
  const table = component.props.children.props.children;
  const tableRows = table.props.children[2].props.children[0];
  assert.equal(new Set(tableRows.map((entry) => entry.key)).size, 3);
  const html = renderToStaticMarkup(component);
  assert.match(html, /30\.00/);
});

test("overview grouping aggregates delivery rows and derives age-first status", () => {
  const orchardRow = (id, overrides = {}) => ({
    id,
    orchard: id,
    variety: "AGN",
    age: 10,
    totalHa: 1,
    actualTonDelivered: 10,
    actualTonHa: 10,
    targetTonHa: 20,
    pctTarget: 50,
    status: "Critical",
    ...overrides,
  });
  const grouped = groupByMatchKey([
    orchardRow("aggregate", { totalHa: 2, actualTonDelivered: 20, targetTonHa: 20 }),
    orchardRow("aggregate", { targetTonHa: 25 }),
    orchardRow("young", { age: 3, totalHa: 1, actualTonDelivered: 0, targetTonHa: 0, status: "Young Orchard" }),
    orchardRow("unmatched", { totalHa: 1, actualTonDelivered: 0, status: "No Delivery" }),
    orchardRow("no-target", { totalHa: 1, actualTonDelivered: 0, targetTonHa: 0, status: "No Target" }),
    orchardRow("critical-boundary", { totalHa: 1, actualTonDelivered: 75, targetTonHa: 100 }),
    orchardRow("under-production-boundary", { totalHa: 1, actualTonDelivered: 85, targetTonHa: 100, status: "Under Production" }),
    orchardRow("stable-boundary", { totalHa: 1, actualTonDelivered: 100, targetTonHa: 100, status: "Stable" }),
    orchardRow("optimal", { totalHa: 1, actualTonDelivered: 101, targetTonHa: 100, status: "Optimal" }),
    orchardRow("missing-hectares", { age: null, totalHa: null, actualTonDelivered: 0, status: "Young Orchard" }),
    orchardRow("missing-age-group", { age: null, status: "No Delivery", actualTonDelivered: 0 }),
    orchardRow("missing-age-group", { age: null, status: "No Target", actualTonDelivered: 0 }),
    orchardRow("fractional-target", { targetTonHa: 55.25 }),
  ]);
  const byId = new Map(grouped.map((item) => [item.id, item]));

  assert.equal(byId.get("aggregate").actualTonDelivered, 30);
  assert.equal(byId.get("aggregate").totalHa, 3);
  assert.equal(byId.get("aggregate").targetTonHa, 25);
  assert.equal(byId.get("aggregate").actualTonHa, 10);
  assert.equal(byId.get("aggregate").pctTargetTonHa, 0.4);
  assert.equal(byId.get("aggregate").pctTarget, 40);
  assert.equal(byId.get("young").status, "Young Orchard");
  assert.equal(byId.get("unmatched").status, "No Delivery");
  assert.equal(byId.get("no-target").status, "No Target");
  assert.equal(byId.get("critical-boundary").status, "Critical");
  assert.equal(byId.get("under-production-boundary").status, "Under Production");
  assert.equal(byId.get("stable-boundary").status, "Stable");
  assert.equal(byId.get("optimal").status, "Optimal");
  assert.equal(byId.get("missing-hectares").status, "Young Orchard");
  assert.equal(byId.get("missing-age-group").status, "No Target");
  assert.equal(byId.get("fractional-target").targetTonHa, 55.25);
  assert.match(renderToStaticMarkup(React.createElement(DataTblTable, { data: [byId.get("fractional-target")] })), />55\.25</);
  assert.equal(seasonalStatus("Jong Blok").status, "Young Orchard");
  assert.equal(seasonalStatus("No Target").status, "No Target");
});
