const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const OUTPUT_DIR = path.join(__dirname, "..", "_site");

function walk(directory) {
  const entries = fs.readdirSync(directory, { withFileTypes: true });
  return entries.flatMap(entry => {
    const full = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

test("every generated img element carries an alt attribute", () => {
  const violations = [];
  for (const file of walk(OUTPUT_DIR)) {
    if (!file.endsWith(".html")) continue;
    const html = fs.readFileSync(file, "utf8");
    const pattern = /<img\b([^>]*)>/gi;
    let match;
    while ((match = pattern.exec(html)) !== null) {
      if (!/\balt\s*=/i.test(match[1])) {
        violations.push(`${path.relative(OUTPUT_DIR, file)}: ${match[0].slice(0, 100)}`);
      }
    }
  }
  assert.deepEqual(violations, [], "all img elements must carry an alt attribute");
});
