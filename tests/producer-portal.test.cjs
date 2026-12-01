const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");
const test = require("node:test");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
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

let session = { user: { userType: "Producer", clientNumber: "123" } };
let queries = [];
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "lucide-react") return new Proxy({}, { get: () => () => null });
  if (request === "@/auth") return { auth: async () => session };
  if (request === "@/lib/mssql") return {
    executeQuery: async (query, params) => {
      queries.push({ query, params });
      if (query.includes("COUNT(*)")) return [{ total: 0 }];
      return [];
    },
  };
  if (request === "next-auth/react") return { useSession: () => ({ data: session, status: "authenticated" }) };
  if (request === "next/headers") return { headers: async () => new Headers() };
  if (request === "next/navigation") {
    return {
      usePathname: () => "/producer-portal",
      useRouter: () => ({ push() {}, replace() {} }),
      useSearchParams: () => new URLSearchParams("season=2025"),
    };
  }
  if (request === "./variety-performance-chart" || request === "./bin-detail-drawer") {
    return { __esModule: true, default: () => null };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const Client = require("../src/app/(main)/producer-portal/client").default;
const Page = require("../src/app/(main)/producer-portal/page").default;
const { NextRequest } = require("next/server");
const binApi = require("../src/app/api/bin-register/route").GET;
const detailApi = require("../src/app/api/bin-register/detail/route").GET;
const singleBinApi = require("../src/app/api/bin-register/[binNumber]/route").GET;
const sensusApi = require("../src/app/api/sensus-data/route").GET;
const producerOptionsApi = require("../src/app/api/producer-options/route").GET;
const palletApi = require("../src/app/api/pallet-journey/route").GET;
const bin = { Orchard: "1", PACKHOUSE: "A", Cultivar: "B", Variety: "C", Bins: 12, BinsKG: 120 };

function renderClient(overrides = {}) {
  return renderToStaticMarkup(React.createElement(Client, {
    journeyBins: [bin],
    binError: null,
    palletJourney: [],
    palletError: null,
    season: "2025",
    selectedProducer: "123",
    ...overrides,
  }));
}

test("portal defaults to dashboard with five reporting tabs and producer bin summary", () => {
  const html = renderClient();
  for (const label of ["Dashboard", "Bin Journey", "Pallet Journey", "Packout", "Cartons"]) {
    assert.match(html, new RegExp(`>${label}</button>`));
  }
  assert.match(html, /data-state="active"[^>]*>.*Dashboard<\/button>/);
  assert.match(html, /Bins Received/);
  assert.match(html, />12<\/p>/);
  assert.doesNotMatch(html, /Market Distribution|Quality Feedback|1,204/);
});

test("admin and employee see producer selection; producers do not", () => {
  for (const role of ["Admin", "Employee"]) {
    session = { user: { userType: role } };
    const html = renderClient();
    assert.match(html, /portal-producer/);
    assert.match(html, /Bins Received/);
  }
  session = { user: { userType: "Producer", clientNumber: "123" } };
  assert.doesNotMatch(renderClient(), /portal-producer/);
});

test("dashboard does not disguise bin errors as zero", () => {
  const failed = renderClient({ journeyBins: [], binError: "Unable to load bin data." });
  assert.match(failed, /Unable to load bin data/);
  assert.doesNotMatch(failed, />0<\/p>/);
});

test("page uses the explicit season for the scoped bin endpoint and reports failures", async () => {
  const originalFetch = global.fetch;
  const requests = [];
  try {
    global.fetch = async (url) => {
      requests.push(url);
      return { ok: true, json: async () => ({ data: [bin] }) };
    };
    session = { user: { userType: "Producer", clientNumber: "123" } };
    const page = await Page({ searchParams: Promise.resolve({ season: "2025", producer: "other" }) });
    const content = page.props.children[1].props.children[1];
    assert.equal(content.props.season, "2025");
    assert.equal(content.props.selectedProducer, "123");
    assert.deepEqual(content.props.journeyBins, [bin]);
    assert.match(requests[0], /\/api\/bin-register\?season=2025&producer=123$/);
    assert.match(requests[1], /\/api\/pallet-journey\?season=2025&producer=123$/);

    requests.length = 0;
    await Page({ searchParams: Promise.resolve({}) });
    assert.equal(requests.length, 0);

    session = { user: { userType: "Admin" } };
    requests.length = 0;
    await Page({ searchParams: Promise.resolve({ season: "2025" }) });
    assert.equal(requests.length, 0);
    global.fetch = async () => ({ ok: false, text: async () => "failed" });
    const failed = await Page({ searchParams: Promise.resolve({ season: "2025", producer: "456" }) });
    const failedContent = failed.props.children[1].props.children[1];
    assert.equal(failedContent.props.selectedProducer, "456");
    assert.match(failedContent.props.binError, /Unable to load/);
  } finally {
    global.fetch = originalFetch;
  }
});

test("scoped endpoints enforce producer identity and filter admins' selected producer", async () => {
  const endpoints = [
    { handler: binApi, path: "/api/bin-register?season=2025" },
    { handler: sensusApi, path: "/api/sensus-data?season=2025" },
    { handler: detailApi, path: "/api/bin-register/detail?season=2025&orchard=1&packhouse=A&cultivar=B&variety=C" },
    { handler: (request) => singleBinApi(request, { params: Promise.resolve({ binNumber: "bin1" }) }), path: "/api/bin-register/bin1?season=2025" },
    { handler: palletApi, path: "/api/pallet-journey?season=2025" },
  ];
  for (const endpoint of endpoints) {
    session = { user: { userType: "Producer", clientNumber: "123" } };
    queries = [];
    const forbidden = await endpoint.handler(new NextRequest(`http://localhost${endpoint.path}&producer=456`));
    assert.equal(forbidden.status, 403);
    assert.equal(queries.length, 0);

    const own = await endpoint.handler(new NextRequest(`http://localhost${endpoint.path}&producer=123`));
    assert.notEqual(own.status, 403);
    assert.ok(queries.length > 0);
    assert.ok(queries.every(({ params }) => params.clientNumber === "123"));

    for (const role of ["Admin", "Employee"]) {
      session = { user: { userType: role } };
      queries = [];
      await endpoint.handler(new NextRequest(`http://localhost${endpoint.path}&producer=456`));
      assert.ok(queries.length > 0);
      assert.ok(queries.every(({ params }) => params.clientNumber === "456"));
    }
  }
});

test("pallet reporting requires a season and an explicitly scoped management request", async () => {
  session = { user: { userType: "Admin" } };
  queries = [];
  assert.equal((await palletApi(new NextRequest("http://localhost/api/pallet-journey?season=2025"))).status, 400);
  assert.equal((await palletApi(new NextRequest("http://localhost/api/pallet-journey?season=bad&producer=123"))).status, 400);
  assert.equal(queries.length, 0);

  session = { user: { userType: "Producer", clientNumber: "123" } };
  const response = await palletApi(new NextRequest("http://localhost/api/pallet-journey?season=2025"));
  assert.equal(response.status, 200);
  assert.equal(queries[0].params.clientNumber, "123");
  assert.equal(queries[0].params.season, 2025);
  assert.match(queries[0].query, /NOT EXISTS/);
});

test("producer options are restricted to management", async () => {
  for (const role of ["Admin", "Employee"]) {
    session = { user: { userType: role } };
    queries = [];
    assert.equal((await producerOptionsApi()).status, 200);
    assert.equal(queries.length, 1);
  }
  session = { user: { userType: "Producer", clientNumber: "123" } };
  queries = [];
  assert.equal((await producerOptionsApi()).status, 403);
  assert.equal(queries.length, 0);
});
