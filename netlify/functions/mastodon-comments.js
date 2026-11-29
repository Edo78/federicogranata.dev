const registry = require("../../src/_data/mastodon.json");
const { discussionFor } = require("../../src/_data/helpers/mastodon");

function createHandler({ data = registry, request = fetch } = {}) {
  return async event => {
    const respond = (statusCode, body, cache = false) => ({
      statusCode,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": cache ? "public, max-age=60" : "no-store",
        ...(cache ? { "Netlify-CDN-Cache-Control": "public, s-maxage=300, durable" } : {}),
        "X-Content-Type-Options": "nosniff",
      },
      body: JSON.stringify(body),
    });
    if (event.httpMethod !== "GET") return respond(405, { error: "Method not allowed" });
    const id = event.queryStringParameters?.article;
    if (typeof id !== "string" || id.length > 250) return respond(400, { error: "Invalid article" });
    const discussion = discussionFor(data, id);
    if (!discussion) return respond(404, { error: "No discussion" });
    try {
      // Only IDs/hosts in the bundled publication registry can be requested.
      // The bot's access token is never used or exposed by this endpoint.
      const response = await request(`${discussion.instance}/api/v1/statuses/${discussion.statusId}/context`, {
        redirect: "error", signal: AbortSignal.timeout(10000),
        headers: { Accept: "application/json" },
      });
      if (!response.ok) return respond(502, { error: "Discussion temporarily unavailable" });
      const context = await response.json();
      if (!Array.isArray(context.descendants)) throw new Error("Invalid context");
      const comments = context.descendants
        .filter(status => status.visibility === "public" && !status.reblog)
        .map(status => ({
          id: status.id,
          parentId: status.in_reply_to_id,
          url: status.url,
          createdAt: status.created_at,
          content: status.content,
          spoiler: status.spoiler_text || "",
          sensitive: Boolean(status.sensitive),
          author: {
            name: status.account?.display_name || status.account?.username || "",
            handle: status.account?.acct || "",
            url: status.account?.url || "",
          },
        }));
      return respond(200, { rootId: discussion.statusId, url: discussion.url, comments }, true);
    } catch {
      return respond(502, { error: "Discussion temporarily unavailable" });
    }
  };
}

exports.handler = createHandler();
exports.createHandler = createHandler;
