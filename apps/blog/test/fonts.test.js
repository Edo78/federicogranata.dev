const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const core = path.dirname(require.resolve("@federicogranata/core"));
const manifest = require(path.join(core, "fonts-manifest.json"));
const directory = path.join(core, "fonts");

test("self-hosted font files retain their recorded bytes and distribution licenses", () => {
  const declared = Object.keys(manifest.sha256).sort();
  assert.deepEqual(fs.readdirSync(directory).filter(name => name.endsWith(".woff2")).sort(), declared);
  for (const name of declared) {
    const data = fs.readFileSync(path.join(directory, name));
    assert.equal(data.toString("ascii", 0, 4), "wOF2");
    assert.equal(createHash("sha256").update(data).digest("hex"), manifest.sha256[name], name);
  }
  for (const family of ["ibm-plex-mono", "ibm-plex-sans", "newsreader"]) {
    const license = fs.readFileSync(path.join(directory, `${family}.LICENSE.txt`), "utf8");
    assert.match(license, /SIL OPEN FONT LICENSE Version 1\.1/);
    assert.match(license, /Copyright/i);
  }
});
