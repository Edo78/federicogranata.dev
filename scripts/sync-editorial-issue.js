#!/usr/bin/env node
const { execFileSync } = require("node:child_process");

const TITLE = "Articoli da verificare";

function gh(args) {
  return execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
}

function syncEditorialIssue({ body, count, repo }, run = gh) {
  if (!repo || !body || !Number.isInteger(count) || count < 0) {
    throw new Error("Repository, body and a non-negative integer count are required");
  }
  // Include closed tickets and all pages; reuse the oldest matching issue.
  const pages = JSON.parse(run([
    "api", `repos/${repo}/issues?labels=editorial-review&state=all&per_page=100`,
    "--paginate", "--slurp",
  ]));
  const existing = pages.flat()
    .filter(issue => !issue.pull_request && issue.title === TITLE)
    .sort((a, b) => a.number - b.number)[0];
  const issue = (...args) => run(["issue", ...args, "--repo", repo]);

  if (!existing) {
    if (count > 0) {
      issue("create", "--title", TITLE, "--label", "editorial-review",
        "--assignee", "Edo78", "--body", body);
    }
    return;
  }

  const number = String(existing.number);
  issue("edit", number, "--body", body, "--add-assignee", "Edo78");
  if (count === 0) {
    if (existing.state === "open") {
      issue("close", number, "--comment", "Nessun articolo richiede revisione — chiudo il promemoria.");
    }
    return;
  }
  if (existing.state === "closed") issue("reopen", number);
  // Body edits alone do not provide a recurring notification.
  issue("comment", number, "--body",
    `@Edo78 Promemoria editoriale: ${count} articoli da verificare. La lista aggiornata è nel corpo dell’issue.`);
}

if (require.main === module) {
  syncEditorialIssue({ body: process.env.BODY, count: Number(process.env.COUNT), repo: process.env.GITHUB_REPOSITORY });
}

module.exports = { syncEditorialIssue };
