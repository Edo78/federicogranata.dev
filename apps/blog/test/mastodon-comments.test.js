const test = require("node:test");
const assert = require("node:assert/strict");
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
