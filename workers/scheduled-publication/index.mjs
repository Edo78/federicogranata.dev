function configuredUrl(value, label) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) throw new Error();
    return url;
  } catch {
    throw new Error(`Invalid ${label} configuration`);
  }
}

export function createScheduler({ request = fetch, clock = Date.now, log = record => console.log(JSON.stringify(record)) } = {}) {
  async function check(env) {
    if (!env.SCHEDULED_BUILD_HOOK) throw new Error("SCHEDULED_BUILD_HOOK is not configured");
    const hook = configuredUrl(env.SCHEDULED_BUILD_HOOK, "Netlify build hook");
    if (hook.origin !== "https://api.netlify.com" || !hook.pathname.startsWith("/build_hooks/")) {
      throw new Error("Invalid Netlify build hook configuration");
    }
    const site = configuredUrl(env.SITE_URL, "SITE_URL");
    let response;
    try {
      response = await request(new URL("/scheduled.json", site), {
        redirect: "manual", signal: AbortSignal.timeout(10000),
        headers: { "Cache-Control": "no-cache", Accept: "application/json" },
      });
    } catch {
      throw new Error("Schedule fetch failed");
    }
    if (!response.ok) throw new Error(`Schedule fetch failed (HTTP ${response.status})`);
    let data;
    try { data = await response.json(); }
    catch { throw new Error("Invalid schedule manifest JSON"); }
    if (!data || typeof data.generatedAt !== "string" || !Number.isFinite(Date.parse(data.generatedAt)) ||
        !Array.isArray(data.scheduled) || !data.scheduled.every(item => typeof item?.at === "string" && Number.isFinite(Date.parse(item.at)))) {
      throw new Error("Invalid schedule manifest");
    }
    const now = clock();
    const due = data.scheduled.filter(item => Date.parse(item.at) <= now).length;
    const result = { due, checkedAt: new Date(now).toISOString(), generatedAt: data.generatedAt };
    if (!due) return { action: "no-due-posts", ...result };
    hook.searchParams.set("trigger_branch", "main");
    hook.searchParams.set("trigger_title", "scheduled publication");
    let build;
    try {
      build = await request(hook, {
        method: "POST", redirect: "manual", signal: AbortSignal.timeout(10000),
        headers: { "Content-Type": "application/json" }, body: "{}",
      });
    } catch {
      throw new Error("Netlify build hook request failed");
    }
    if (!build.ok) throw new Error(`Build hook failed (HTTP ${build.status})`);
    return { action: "build-requested", ...result };
  }

  async function scheduled(controller, env) {
    const started = clock();
    const timing = {
      event: "scheduled-publication", cron: controller.cron,
      scheduledAt: new Date(controller.scheduledTime).toISOString(),
      startedAt: new Date(started).toISOString(),
      delayMs: Math.max(0, started - controller.scheduledTime),
    };
    try {
      const result = await check(env);
      log({ ...timing, ...result });
    } catch (error) {
      log({ ...timing, action: "failed", message: error.message });
      throw error;
    }
  }

  return { check, scheduled };
}

const scheduler = createScheduler();
export const checkSchedule = scheduler.check;
export default { scheduled: scheduler.scheduled };
