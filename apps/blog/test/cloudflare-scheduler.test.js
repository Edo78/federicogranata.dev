const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const NOW = Date.parse("2026-12-01T10:00:00Z");
const env = {
  SITE_URL: "https://blog.example",
  SCHEDULED_BUILD_HOOK: "https://api.netlify.com/build_hooks/private-test-hook?trigger_branch=wrong",
};

async function setup({ timestamps = [], scenario = "ok", manifest, clock = () => NOW } = {}) {
  const { createScheduler } = await import("../../../workers/scheduled-publication/index.mjs");
  const calls = [];
  const logs = [];
  const scheduler = createScheduler({
    clock, log: value => logs.push(value),
    async request(input, options = {}) {
      calls.push({ url: String(input), ...options });
      if (options.method !== "POST") {
        if (scenario === "network-error") throw new Error(env.SCHEDULED_BUILD_HOOK);
        return new Response(manifest || JSON.stringify({
          generatedAt: "2026-12-01T09:00:00Z", scheduled: timestamps.map(at => ({ at })),
        }), { status: scenario === "unavailable" ? 503 : scenario === "redirect" ? 302 : 200,
          headers: scenario === "redirect" ? { Location: "https://external.example/" } : {} });
      }
      if (scenario === "hook-network-error") throw new Error(env.SCHEDULED_BUILD_HOOK);
      return new Response("{}", { status: scenario === "hook-error" ? 500 : scenario === "hook-redirect" ? 302 : 202,
        headers: scenario === "hook-redirect" ? { Location: "https://external.example/" } : {} });
    },
  });
  return { scheduler, calls, logs };
}

test("the Worker reads one JSON and requests no rebuild for empty or future schedules", async () => {
  for (const timestamps of [[], ["2026-12-01T11:00:00Z"]]) {
    const { scheduler, calls } = await setup({ timestamps });
    const result = await scheduler.check(env);
    assert.equal(result.action, "no-due-posts");
    assert.equal(result.due, 0);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://blog.example/scheduled.json");
    assert.equal(calls[0].redirect, "manual");
  }
});

test("the Worker sends exactly one Netlify request for due timestamps and forces main", async () => {
  const { scheduler, calls } = await setup({ timestamps: [new Date(NOW).toISOString(), "2026-12-01T09:30:00Z", "2026-12-02T10:00:00Z"] });
  const result = await scheduler.check(env);
  assert.equal(result.action, "build-requested");
  assert.equal(result.due, 2);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].method, "POST");
  assert.equal(calls[1].redirect, "manual");
  assert.equal(new URL(calls[1].url).searchParams.get("trigger_branch"), "main");
  assert.equal(calls[1].body, "{}");
});

test("the Cron handler records expected and actual invocation times for heartbeat monitoring", async () => {
  const { scheduler, logs } = await setup();
  await scheduler.scheduled({ cron: "*/15 * * * *", scheduledTime: NOW - 40000 }, env);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].action, "no-due-posts");
  assert.equal(logs[0].delayMs, 40000);
  assert.equal(logs[0].scheduledAt, "2026-12-01T09:59:20.000Z");
  assert.equal(logs[0].startedAt, "2026-12-01T10:00:00.000Z");
  assert.ok(!JSON.stringify(logs).includes("private-test-hook"));
});

test("a delayed Cron compares deadlines with execution time rather than its planned time", async () => {
  const { scheduler, calls, logs } = await setup({
    timestamps: ["2026-12-01T10:01:00Z"], clock: () => NOW + 600000,
  });
  await scheduler.scheduled({ cron: "*/15 * * * *", scheduledTime: NOW }, env);
  assert.equal(calls.filter(call => call.method === "POST").length, 1);
  assert.equal(logs[0].action, "build-requested");
  assert.equal(logs[0].delayMs, 600000);
});

test("HTTP and network failures mark Cron invocations as failed without exposing secrets", async () => {
  for (const scenario of ["unavailable", "network-error", "hook-error", "hook-network-error"]) {
    const { scheduler, calls, logs } = await setup({ scenario, timestamps: [new Date(NOW).toISOString()] });
    await assert.rejects(scheduler.scheduled({ cron: "*/15 * * * *", scheduledTime: NOW }, env), error => {
      assert.ok(!error.message.includes("private-test-hook"));
      assert.match(error.message, /failed/);
      return true;
    });
    assert.equal(logs[0].action, "failed");
    assert.ok(!JSON.stringify(logs).includes("private-test-hook"));
    if (scenario === "unavailable" || scenario === "network-error") assert.equal(calls.length, 1);
  }
});

test("redirects are not followed for either the manifest or the secret-bearing hook", async () => {
  for (const scenario of ["redirect", "hook-redirect"]) {
    const { scheduler, calls } = await setup({ scenario, timestamps: [new Date(NOW).toISOString()] });
    await assert.rejects(scheduler.check(env), /failed \(HTTP 302\)/);
    assert.equal(calls.length, scenario === "redirect" ? 1 : 2);
    assert.ok(calls.every(call => call.redirect === "manual"));
    assert.ok(!calls.some(call => call.url.startsWith("https://external.example")));
  }
});

test("malformed manifests and invalid configuration cannot trigger builds", async () => {
  for (const manifest of ['{"scheduled":[]}', '{"generatedAt":"invalid","scheduled":[]}', '{"generatedAt":"2026-12-01","scheduled":[{"at":"invalid"}]}', "not json"]) {
    const { scheduler, calls } = await setup({ manifest });
    await assert.rejects(scheduler.check(env), /Invalid schedule manifest/);
    assert.equal(calls.length, 1);
  }
  for (const configuration of [
    { ...env, SCHEDULED_BUILD_HOOK: "" },
    { ...env, SCHEDULED_BUILD_HOOK: "https://external.example/build_hooks/test" },
    { ...env, SCHEDULED_BUILD_HOOK: "invalid" },
    { ...env, SITE_URL: "http://blog.example" },
  ]) {
    const { scheduler, calls } = await setup();
    await assert.rejects(scheduler.check(configuration), /configuration|not configured/);
    assert.equal(calls.length, 0);
  }
});

test("the Worker configuration enables a 15-minute cron with logs and no public HTTP endpoint", async () => {
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, "../../../workers/scheduled-publication/wrangler.jsonc"), "utf8"));
  assert.deepEqual(config.triggers.crons, ["*/15 * * * *"]);
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  assert.equal(config.observability.enabled, true);
  assert.equal(config.observability.head_sampling_rate, 1);
  assert.equal(config.vars.SITE_URL, "https://blog.federicogranata.dev");
  assert.ok(!JSON.stringify(config).includes("SCHEDULED_BUILD_HOOK"));
  const worker = await import("../../../workers/scheduled-publication/index.mjs");
  assert.equal(typeof worker.default.scheduled, "function");
  assert.equal(worker.default.fetch, undefined);
});
