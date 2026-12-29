import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const openRequestLifetime = 5000;

function questSummary(text) {
  if (typeof text !== "string") return "";
  const lines = text.replace(/```[\s\S]*?```/g, " ")
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);
  const explicit = lines.find(line => /^(?:task|goal|objective):\s+\S/i.test(line));
  const sentences = lines.join(" ").split(/(?<=[.!?])\s+/);
  const summary = explicit?.replace(/^[^:]+:\s+/, "")
    || sentences.find(sentence => /^focus on /i.test(sentence))
    || sentences.find(sentence => !/^(you are\b|your role is\b|discuss only\b|only your\b|final response\b)/i.test(sentence));
  const clean = (summary || "").replace(/[`*_]/g, "").replace(/\s+/g, " ").trim();
  if (clean.length <= 140) return clean;
  const shortened = clean.slice(0, 139);
  const lastSpace = shortened.lastIndexOf(" ");
  return `${lastSpace > 90 ? shortened.slice(0, lastSpace) : shortened}…`;
}

export default {
  id: "local.herdr-guild",
  setup(api) {
    const terminal = process.env.HC_TERMINAL_ID;
    // Herdr uses base-36 terminal addresses (for example, t1v).
    if (!/^t[0-9a-z]+$/.test(terminal ?? "") || !process.env.HC_TERMINAL_SOCKET) return;
    const config = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
    const directory = join(process.env.HERDR_APP_HOME || join(config, "herdr-app"), "data", "redline-guild");
    const destination = join(directory, `${terminal}.json`);
    const requests = join(directory, `${terminal}.open.json`);
    const replies = join(directory, `${terminal}.open-result.json`);
    const temporary = join(directory, `.${terminal}-${process.pid}.tmp`);
    const temporaryReply = join(directory, `.${terminal}-open-${process.pid}.tmp`);
    let stopped = false;
    let pending;
    let opening;
    let handledRequest;
    let previous = "";
    let written = 0;
    const summaries = new Map();

    const routeID = () => {
      const route = api.ui.router.current();
      return route.type === "session" ? route.sessionID : null;
    };

    async function inQuestFamily(id, root, signal) {
      if (id === root) return false;
      const seen = new Set();
      for (let next = id; next && !seen.has(next);) {
        seen.add(next);
        // Use the service here: the TUI cache can still contain a deleted session.
        const response = await api.client.session.get({ sessionID: next }, { signal });
        if (response.response?.status === 404) return false;
        const session = response.data?.data ?? response.data ?? response;
        if (session?.id !== next) throw new Error("Session lookup unavailable");
        if (session.parentID === root) return true;
        next = session.parentID;
      }
      return false;
    }

    async function openRequestedSession() {
      const raw = await readFile(requests, "utf8").catch(() => null);
      if (!raw || raw === handledRequest || stopped) return;
      handledRequest = raw;
      const request = JSON.parse(raw);
      if (!request || !/^ses[_a-zA-Z0-9]+$/.test(request.root) || !/^ses[_a-zA-Z0-9]+$/.test(request.id)
        || !Number.isFinite(request.at) || Math.abs(Date.now() - request.at) >= openRequestLifetime) return;

      const requestId = request.requestId;
      const reply = requestId && await readFile(replies, "utf8").then(JSON.parse).catch(() => null);
      if (reply && reply.requestId === requestId) return;

      const selected = routeID();
      const deadline = request.at + openRequestLifetime;
      let status = "unavailable";
      try {
        const signal = AbortSignal.timeout(Math.max(1, deadline - Date.now()));
        const found = await inQuestFamily(request.id, request.root, signal);
        // A newer click or a manual session switch wins over a slow lookup.
        if (raw !== await readFile(requests, "utf8") || stopped || Date.now() >= deadline) return;
        if (!found) status = "not-found";
        else if (routeID() === selected || routeID() === request.id) {
          if (routeID() !== request.id) api.ui.router.navigate({ type: "session", sessionID: request.id });
          if (routeID() === request.id) status = "opened";
        }
      } catch (error) {
        if (error?.name === "SessionNotFoundError") status = "not-found";
      }
      if (!requestId || stopped || Date.now() >= deadline) return;
      await writeFile(temporaryReply, JSON.stringify({ requestId, status }), { mode: 0o600 });
      if (!stopped) await rename(temporaryReply, replies);
    }

    async function readQuestSummaries(sessions) {
      const now = Date.now();
      const pending = [...sessions.values()]
        .filter(session => !summaries.has(session.id) || summaries.get(session.id).retryAt <= now)
        .slice(0, 6);
      await Promise.all(pending.map(async session => {
        let description = "";
        try {
          const result = await api.client.message.list({ sessionID: session.id, order: "asc", limit: 1, type: "user" });
          description = questSummary(result.data?.find(message => message.type === "user")?.text);
        } catch {
          // Keep the quest title visible while its task text is unavailable.
        }
        if (summaries.size >= 180 && !summaries.has(session.id)) summaries.delete(summaries.keys().next().value);
        summaries.set(session.id, { description, retryAt: description ? Infinity : now + 20_000 });
      }));
    }

    async function publish() {
      const selected = routeID();
      const root = selected && (api.data.session.root?.(selected) || selected);
      const children = [];
      if (root) {
        const [activeResponse, listResponse] = await Promise.all([
          api.client.session.active(),
          api.client.session.list({ parentID: root, limit: 40, order: "desc" }),
        ]);
        const active = activeResponse.data ?? activeResponse;
        const direct = listResponse.data;
        if (!active || !Array.isArray(direct)) return;

        const members = new Map(direct.map(session => [session.id, session]));
        const family = api.data.session.familyIDs?.(root) ?? api.data.session.family?.(root) ?? [];
        for (const id of family) {
          const session = api.data.session.get(id);
          if (session?.parentID && !members.has(id)) members.set(id, session);
        }
        await readQuestSummaries(members);
        for (const session of members.values()) {
          const updated = session.time.updated;
          const state = active[session.id]?.type;
          const blocked = (api.data.session.permission.list(session.id)?.length ?? 0)
            + (api.data.session.form.list(session.id)?.length ?? 0);
          children.push({
            id: session.id,
            parent: session.parentID,
            name: session.agent || "Subagent",
            title: session.title?.slice(0, 160),
            model: session.model?.id,
            description: summaries.get(session.id)?.description || undefined,
            status: blocked ? "blocked" : state ? "working" : session.outcome === "succeeded" ? "done"
              : session.outcome === "failed" || session.outcome === "interrupted" ? session.outcome : "idle",
            created: session.time.created,
            updated,
            finished: session.time.idle,
          });
        }
      }
      if (stopped || selected !== routeID()) return;
      children.sort((a, b) => a.created - b.created || a.id.localeCompare(b.id));
      const snapshot = { root, children };
      const signature = JSON.stringify(snapshot);
      const now = Date.now();
      if (signature === previous && now - written < 5000) return;
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await writeFile(temporary, JSON.stringify({ ...snapshot, written: now }), { mode: 0o600 });
      if (stopped) return;
      await rename(temporary, destination);
      previous = signature;
      written = now;
    }

    function refresh() {
      if (stopped) return;
      opening ??= openRequestedSession().catch(() => {}).finally(() => { opening = undefined; });
      pending ??= publish().catch(() => {
        // A disconnect leaves the last snapshot to expire in Herdr.
      }).finally(() => { pending = undefined; });
    }

    const interval = setInterval(refresh, 1200);
    interval.unref?.();
    const unlisten = api.data.listen(refresh);
    refresh();
    return () => {
      stopped = true;
      clearInterval(interval);
      unlisten();
      void Promise.allSettled([pending, opening]).then(() => Promise.all([
        rm(temporary, { force: true }),
        rm(temporaryReply, { force: true }),
      ])).catch(() => {});
    };
  },
};
