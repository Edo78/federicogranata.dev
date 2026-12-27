const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createHandler } = require("../netlify/functions/mastodon-comments");

const data = {
  instance: "https://social.example",
  posts: { article: { state: "posted", statusId: "99", statusUrl: "https://social.example/@bot/99" } },
};
const event = article => ({ httpMethod: "GET", queryStringParameters: { article } });

test("comments proxy accepts only recorded discussions and GET requests", async () => {
  const handler = createHandler({ data, request: async () => { throw new Error("must not fetch"); } });
  assert.equal((await handler(event("https://evil.example"))).statusCode, 404);
  assert.equal((await handler(event("__proto__"))).statusCode, 404);
  assert.equal((await handler(event(undefined))).statusCode, 400);
  assert.equal((await handler({ ...event("article"), httpMethod: "POST" })).statusCode, 405);
});

test("comments proxy returns only public replies, with no tokens or private account metadata", async () => {
  const requests = [];
  const reply = { id: "100", in_reply_to_id: "99", visibility: "public", content: "<p>Hello</p>",
    account: { username: "reader", acct: "reader@remote.example", url: "https://remote.example/@reader", email: "private@example.com" } };
  const handler = createHandler({ data, request: async (url, options) => {
    requests.push({ url, options });
    return { ok: true, json: async () => ({ descendants: [reply, { ...reply, id: "101", visibility: "unlisted" }, { ...reply, id: "102", visibility: "private" }] }) };
  } });
  const response = await handler(event("article"));
  assert.equal(response.statusCode, 200);
  assert.equal(JSON.parse(response.body).comments.length, 1);
  assert.ok(!response.body.includes("private@example.com"));
  assert.equal(requests[0].url, "https://social.example/api/v1/statuses/99/context");
  assert.equal(requests[0].options.headers.Authorization, undefined);
  assert.equal(requests[0].options.redirect, "error");
  assert.match(response.headers["Netlify-CDN-Cache-Control"], /300/);
});

test("unavailable, deleted and invalid remote threads return retryable errors without being cached", async () => {
  for (const request of [
    async () => ({ ok: false, status: 404 }),
    async () => { throw new Error("Timeout with sensitive upstream details"); },
    async () => ({ ok: true, json: async () => ({}) }),
  ]) {
    const response = await createHandler({ data, request })(event("article"));
    assert.equal(response.statusCode, 502);
    assert.equal(response.headers["Cache-Control"], "no-store");
    assert.ok(!response.body.includes("sensitive"));
  }
});

test("load-comments button exposes a GoatCounter click event hook", () => {
  const partial = fs.readFileSync(
    path.join(__dirname, "../../../packages/core/partials/mastodon-comments.njk"),
    "utf8",
  );
  assert.match(partial, /data-load-comments[^>]*data-goatcounter-click="load-comments"/);
});

test("comments section records a GoatCounter event the first time it enters the viewport", () => {
  const source = fs.readFileSync(
    path.join(__dirname, "../src/public/js/mastodon-comments.js"),
    "utf8",
  );

  const observedTargets = [];
  let observerCallback = null;
  class FakeIntersectionObserver {
    constructor(cb) { observerCallback = cb; }
    observe(target) { observedTargets.push(target); }
    disconnect() {}
  }

  const button = { addEventListener() {}, hidden: true };
  const section = {
    dataset: { article: "x" },
    querySelector(selector) {
      if (selector === "[data-load-comments]") return button;
      if (selector === "[data-comments-status]") return { textContent: "" };
      if (selector === "[data-comments-list]") return { replaceChildren() {} };
      return null;
    },
  };
  const gcCalls = [];
  const context = {
    document: {
      querySelectorAll: selector =>
        selector === "[data-mastodon-discussion]" ? [section] : [],
    },
    window: { goatcounter: { count: options => gcCalls.push(options) } },
    location: { pathname: "/post/" },
    IntersectionObserver: FakeIntersectionObserver,
    URLSearchParams,
    AbortSignal: { timeout: () => null },
  };
  vm.runInNewContext(source, context);

  assert.equal(observedTargets.length, 1);
  assert.equal(observedTargets[0], section);

  const disconnected = [];
  observerCallback([{ isIntersecting: false }], { disconnect: () => disconnected.push("early") });
  assert.equal(gcCalls.length, 0);
  assert.equal(disconnected.length, 0);

  observerCallback([{ isIntersecting: true }], { disconnect: () => disconnected.push("hit") });
  assert.equal(gcCalls.length, 1);
  assert.equal(gcCalls[0].path, "comments-in-view");
  assert.equal(gcCalls[0].title, "/post/");
  assert.equal(gcCalls[0].event, true);
  assert.deepEqual(disconnected, ["hit"]);

  observerCallback([{ isIntersecting: true }], { disconnect: () => disconnected.push("again") });
  assert.equal(gcCalls.length, 2,
    "the observer is disconnected by the caller; the client does not track its own state");
});

test("comments viewport tracking is silently skipped when IntersectionObserver is missing", () => {
  const source = fs.readFileSync(
    path.join(__dirname, "../src/public/js/mastodon-comments.js"),
    "utf8",
  );
  const button = { addEventListener() {}, hidden: true };
  const section = {
    dataset: { article: "x" },
    querySelector(selector) {
      if (selector === "[data-load-comments]") return button;
      if (selector === "[data-comments-status]") return { textContent: "" };
      if (selector === "[data-comments-list]") return { replaceChildren() {} };
      return null;
    },
  };
  const gcCalls = [];
  const context = {
    document: {
      querySelectorAll: selector =>
        selector === "[data-mastodon-discussion]" ? [section] : [],
    },
    window: { goatcounter: { count: options => gcCalls.push(options) } },
    location: { pathname: "/post/" },
    URLSearchParams,
    AbortSignal: { timeout: () => null },
  };
  assert.doesNotThrow(() => vm.runInNewContext(source, context));
  assert.equal(gcCalls.length, 0);
});
