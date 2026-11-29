const test = require("node:test");
const assert = require("node:assert/strict");
const { syncEditorialIssue } = require("../scripts/sync-editorial-issue");

function sync(pages, count = 2) {
  const calls = [];
  syncEditorialIssue({ body: "Updated checklist", count, repo: "Edo78/federicogranata.dev" }, args => {
    calls.push(args);
    return args[0] === "api" ? JSON.stringify(pages) : "";
  });
  return calls;
}
const ticket = (number, state = "open") => ({ number, state, title: "Articoli da verificare" });
const actions = calls => calls.slice(1).map(args => args[1]);

test("creates an assigned reminder only when there are pending posts", () => {
  const calls = sync([[]]);
  assert.deepEqual(actions(calls), ["create"]);
  assert.ok(calls[1].includes("--assignee"));
  assert.ok(calls[1].includes("Edo78"));
  assert.deepEqual(actions(sync([[]], 0)), []);
});

test("reuses a closed ticket from later pages, updates, assigns and reopens it", () => {
  const calls = sync([[{ ...ticket(1), title: "Other issue" }], [ticket(8, "closed")]]);
  assert.ok(calls[0].includes("--paginate"));
  assert.ok(calls[0][1].includes("state=all"));
  assert.deepEqual(actions(calls), ["edit", "reopen", "comment"]);
  assert.equal(calls[1][2], "8");
  assert.ok(calls[1].includes("Updated checklist"));
  assert.ok(calls[1].includes("--add-assignee"));
  assert.ok(calls[3].some(arg => arg.includes("@Edo78")));
});

test("keeps using the oldest ticket and sends reminders even if list is unchanged", () => {
  for (let run = 0; run < 2; run++) {
    const calls = sync([[ticket(20), ticket(8)]]);
    assert.deepEqual(actions(calls), ["edit", "comment"]);
    assert.equal(calls[1][2], "8");
  }
});

test("updates and closes empty reminders without repeatedly commenting on closed tickets", () => {
  assert.deepEqual(actions(sync([[ticket(8)]], 0)), ["edit", "close"]);
  assert.deepEqual(actions(sync([[ticket(8, "closed")]], 0)), ["edit"]);
});

test("rejects invalid counts before making GitHub calls", () => {
  assert.throws(() => sync([[]], NaN), /non-negative integer/);
});
