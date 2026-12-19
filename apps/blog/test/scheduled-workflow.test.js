const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const yaml = require("js-yaml");

const REPO_ROOT = path.resolve(__dirname, "../../..");
const workflow = yaml.load(fs.readFileSync(path.join(REPO_ROOT, ".github/workflows/publish-scheduled.yml"), "utf8"));
const step = workflow.jobs["trigger-when-due"].steps.find(item => item.id === "check");
const NOW = "2026-12-01T10:00:00.000Z";

function execute(t, { timestamps = [], scenario = "ok", hook = "https://api.netlify.com/build_hooks/private-test-hook?trigger_branch=wrong", manifest } = {}) {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "schedule-workflow-test-"));
  t.after(() => fs.rmSync(workspace, { recursive: true, force: true }));
  const requests = path.join(workspace, "requests.jsonl");
  const preload = path.join(workspace, "fetch.cjs");
  fs.writeFileSync(preload, `
const fs = require("node:fs");
Date.now = () => Date.parse("${NOW}");
global.fetch = async (input, options = {}) => {
  const url = String(input);
  fs.appendFileSync(process.env.REQUEST_LOG, JSON.stringify({ url, method: options.method || "GET", body: options.body, redirect: options.redirect }) + "\\n");
  if ((options.method || "GET") === "GET") {
    if (process.env.SCENARIO === "network-error") throw new Error("network error");
    return new Response(process.env.MANIFEST, { status: process.env.SCENARIO === "unavailable" ? 503 : 200 });
  }
  return new Response("{}", { status: process.env.SCENARIO === "hook-error" ? 500 : 202 });
};
`);
  const result = spawnSync("bash", ["-e", "-c", step.run], {
    encoding: "utf8", timeout: 10000, cwd: REPO_ROOT,
    env: { ...process.env, NODE_OPTIONS: `--require ${preload}`, REQUEST_LOG: requests,
      SCHEDULED_BUILD_HOOK: hook, SITE_URL: "https://blog.example", SCENARIO: scenario,
      MANIFEST: manifest || JSON.stringify({ generatedAt: "2026-12-01T09:00:00.000Z", scheduled: timestamps.map(at => ({ at })) }),
    },
  });
  assert.ifError(result.error);
  const calls = fs.existsSync(requests) ? fs.readFileSync(requests, "utf8").trim().split("\n").map(line => JSON.parse(line)) : [];
  assert.ok(!(result.stdout + result.stderr).includes("private-test-hook"), "logs must not expose the hook URL");
  return { ...result, calls };
}

test("the actual scheduled workflow fetches one JSON and triggers no build when empty or not due", t => {
  for (const timestamps of [[], ["2026-12-01T11:00:00Z"]]) {
    const result = execute(t, { timestamps });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.calls.length, 1);
    assert.equal(result.calls[0].url, "https://blog.example/scheduled.json");
    assert.equal(result.calls[0].method, "GET");
  }
});

test("one or more due timestamps trigger exactly one build of main", t => {
  const result = execute(t, { timestamps: [NOW, "2026-12-01T09:30:00Z", "2026-12-02T10:00:00Z"] });
  assert.equal(result.status, 0, result.stderr);
  const posts = result.calls.filter(call => call.method === "POST");
  assert.equal(posts.length, 1);
  assert.equal(new URL(posts[0].url).searchParams.get("trigger_branch"), "main");
  assert.equal(posts[0].redirect, "manual");
  assert.equal(posts[0].body, "{}");
});

test("missing hook skips the manual fallback; unavailable manifests fail without triggering builds", t => {
  const missing = execute(t, { hook: "" });
  assert.equal(missing.status, 0);
  assert.equal(missing.calls.length, 0);
  for (const scenario of ["unavailable", "network-error"]) {
    const result = execute(t, { scenario, timestamps: [NOW] });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Schedule fetch failed/);
    assert.ok(result.calls.every(call => call.method === "GET"));
  }
});

test("GitHub has no automatic scheduler and the manual fallback checks out only the Worker code", () => {
  assert.ok(!workflow.on.schedule);
  assert.ok(Object.hasOwn(workflow.on, "workflow_dispatch"));
  const checkout = workflow.jobs["trigger-when-due"].steps[0];
  assert.equal(checkout.with["sparse-checkout"], "workers/scheduled-publication");
  assert.equal(checkout.with["persist-credentials"], false);
});

test("invalid schedule data or failed hooks produce a visible failure without leaking the hook", t => {
  for (const manifest of ['{"scheduled":[]}', '{"generatedAt":"2026-12-01","scheduled":[{"at":"invalid"}]}', "not json"]) {
    const result = execute(t, { manifest });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Invalid schedule manifest/);
    assert.ok(result.calls.every(call => call.method === "GET"));
  }
  const hook = execute(t, { scenario: "hook-error", timestamps: [NOW] });
  assert.equal(hook.status, 1);
  assert.match(hook.stderr, /Build hook failed \(HTTP 500\)/);
});
