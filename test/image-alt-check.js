const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Parser } = require('htmlparser2');

function imagesWithoutAlt(html) {
  const violations = [];
  new Parser({
    onopentag(name, attrs) {
      if (name === 'img' && !attrs.alt?.trim()) violations.push(attrs.src ?? '(senza src)');
    },
  }).end(html);
  return violations;
}

function assertImageAlternatives(output) {
  const violations = [];
  for (const entry of fs.readdirSync(output, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.html')) continue;
    const file = path.join(entry.parentPath, entry.name);
    for (const src of imagesWithoutAlt(fs.readFileSync(file, 'utf8'))) {
      violations.push(`${path.relative(output, file)}: ${src}`);
    }
  }
  assert.deepEqual(violations, [], 'Every generated img must have nonblank alt text');
}

module.exports = { assertImageAlternatives, imagesWithoutAlt };
