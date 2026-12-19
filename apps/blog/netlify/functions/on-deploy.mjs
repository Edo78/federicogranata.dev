const WORKFLOW_URL = "https://api.github.com/repos/Edo78/federicogranata.dev/actions/workflows/mastodon.yml/dispatches";

export function createDeployHandler({ env = process.env, request = fetch, log = record => console.log(JSON.stringify(record)) } = {}) {
  return async event => {
    const deploy = event?.deploy;
    // Netlify authenticates built-in events with its platform signature. Use
    // deployment metadata, not build-only environment variables, as the gate.
    if ((env.CONTEXT && env.CONTEXT !== "production") ||
        deploy?.context !== "production" || deploy.branch !== "main" || deploy.state !== "ready" ||
        typeof deploy.publishedAt !== "string" || !Number.isFinite(Date.parse(deploy.publishedAt)) ||
        typeof deploy.commitRef !== "string" || !/^[a-f0-9]{40}$/.test(deploy.commitRef)) {
      const result = { event: "mastodon-after-deploy", action: "ignored" };
      log(result);
      return result;
    }
    const metadata = { event: "mastodon-after-deploy", deployId: deploy.id, commit: deploy.commitRef };
    try {
      if (!env.MASTODON_DISPATCH_TOKEN) throw new Error("MASTODON_DISPATCH_TOKEN is not configured");
      let response;
      try {
        response = await request(WORKFLOW_URL, {
          method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
          headers: {
            Authorization: `Bearer ${env.MASTODON_DISPATCH_TOKEN}`,
            Accept: "application/vnd.github+json", "Content-Type": "application/json",
            "X-GitHub-Api-Version": "2022-11-28",
          },
          body: JSON.stringify({ ref: "main" }),
        });
      } catch {
        throw new Error("Mastodon workflow dispatch request failed");
      }
      if (!response.ok) throw new Error(`Mastodon workflow dispatch failed (HTTP ${response.status})`);
      const result = { ...metadata, action: "dispatched" };
      log(result);
      return result;
    } catch (error) {
      log({ ...metadata, action: "failed", message: error.message });
      throw error;
    }
  };
}

const handle = createDeployHandler();
export default {
  async deploySucceeded(event) {
    await handle(event);
  },
};
