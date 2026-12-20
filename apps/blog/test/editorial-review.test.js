const test = require("node:test");
const assert = require("node:assert/strict");
const { reviewReasons } = require("../scripts/editorial-review");
const now = new Date("2026-11-01T12:00:00Z");
const reasons = data => reviewReasons(data, now);

test("archived posts and drafts never need editorial review", () => {
  assert.deepEqual(reasons({ status: "archived", date: "2000-01-01" }), []);
  assert.deepEqual(reasons({ status: "archived", lastVerified: "2000-01-01" }), []);
  assert.deepEqual(reasons({ published: false, status: "needs-review", date: "2000-01-01" }), []);
});

test("needs-review is flagged even when verification is recent", () => {
  assert.deepEqual(reasons({ status: "needs-review", lastVerified: "2026-10-31" }), ["status: needs-review"]);
});

test("verification resets the reminder and calendar-month approximation stays in use", () => {
  assert.equal(reasons({ date: "2025-11-30" }).length, 1);
  assert.deepEqual(reasons({ date: "2000-01-01", lastVerified: "2026-10-01" }), []);
  assert.equal(reviewReasons({ lastVerified: "2026-10-01" }, new Date("2027-10-01")).length, 1);
});
