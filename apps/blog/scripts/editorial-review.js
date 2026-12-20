#!/usr/bin/env node
/**
 * Lists posts that deserve an editorial review and emits a Markdown body
 * suitable for a GitHub issue. A post is flagged when:
 *   - status === "needs-review"
 *   - lastVerified is older than STALE_MONTHS (default 12)
 *   - lastVerified is missing and the post is older than STALE_MONTHS
 *
 * Draft posts (published: false) and archived posts are ignored.
 *
 * Writes nothing: prints the Markdown body on stdout and a JSON summary on
 * stderr. The CI workflow decides whether to open/update/close the issue
 * based on the body length and the summary count.
 */

const fs = require("node:fs");
const path = require("node:path");
const yaml = require("js-yaml");

const POSTS_DIR = path.join(__dirname, "..", "src", "content", "posts");
const STALE_MONTHS = Number(process.env.STALE_MONTHS || 12);
const now = new Date();

function readFrontmatter(filePath) {
  const raw = fs.readFileSync(filePath, "utf8");
  if (!raw.startsWith("---")) return null;
  const end = raw.indexOf("\n---", 3);
  if (end === -1) return null;
  return yaml.load(raw.slice(3, end));
}

function monthsBetween(later, earlier) {
  return (later.getFullYear() - earlier.getFullYear()) * 12 + (later.getMonth() - earlier.getMonth());
}

function toDate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function reviewReasons(data, date = now, staleMonths = STALE_MONTHS) {
  if (!data || data.published === false || data.status === "archived") return [];
  const verified = toDate(data.lastVerified);
  const ref = verified || toDate(data.date);
  const months = ref ? monthsBetween(date, ref) : null;
  const reasons = [];
  if (data.status === "needs-review") reasons.push("status: needs-review");
  if (months !== null && months >= staleMonths) {
    reasons.push(verified
      ? `lastVerified ${months} mesi fa`
      : `nessun lastVerified, pubblicato ${months} mesi fa`);
  }
  return reasons;
}

function main() {
  const flagged = [];
  for (const file of fs.readdirSync(POSTS_DIR)) {
    if (!file.endsWith(".md")) continue;
    const data = readFrontmatter(path.join(POSTS_DIR, file));
    const reasons = reviewReasons(data);
    if (!reasons.length) continue;

    flagged.push({
      file,
      title: data.title || file,
      category: data.category || "",
      reasons,
    });
  }

  flagged.sort((a, b) => a.file.localeCompare(b.file));

  const lines = [];
  lines.push(`Aggiornato il ${now.toISOString().slice(0, 10)} (soglia: ${STALE_MONTHS} mesi).`);
  lines.push("");
  if (flagged.length === 0) {
    lines.push("Nessun articolo richiede revisione.");
  } else {
    for (const item of flagged) {
      const where = item.category ? ` (${item.category})` : "";
      lines.push(`- [ ] **${item.title}**${where} — ${item.reasons.join("; ")}  `);
      lines.push(`  \`apps/blog/src/content/posts/${item.file}\``);
    }
  }
  process.stdout.write(lines.join("\n") + "\n");
  process.stderr.write(JSON.stringify({ count: flagged.length }) + "\n");
}

if (require.main === module) main();
module.exports = { reviewReasons };
