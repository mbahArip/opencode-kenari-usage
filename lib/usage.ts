import type { SessionInfo, TokenUsageInfo } from "@opencode/client";

export type ModelKey = string;

export interface ModelUsage {
  cost: number;
  tokens: number;
  input: number;
  output: number;
  reasoning: number;
  cache: number;
  sessions: number;
}

export interface UsageSlice {
  sessions: number;
  cost: number;
  tokens: number;
  input: number;
  output: number;
  reasoning: number;
  cache: number;
  byModel: Record<string, ModelUsage>;
}

export interface UsageSummary {
  today: UsageSlice;
  last24h: UsageSlice;
  last7d: UsageSlice;
  last30d: UsageSlice;
}

export interface SessionLike {
  model?: { providerID?: string; id?: string } | null;
  cost?: number | null;
  tokens?: TokenUsageInfo | null;
  time?: { created?: number | null } | null;
}

export function modelKey(session: { model?: { providerID?: string; id?: string } | null }): string {
  return `${session.model?.providerID ?? "unknown"}/${session.model?.id ?? "unknown"}`;
}

function emptySlice(): UsageSlice {
  return {
    sessions: 0,
    cost: 0,
    tokens: 0,
    input: 0,
    output: 0,
    reasoning: 0,
    cache: 0,
    byModel: {},
  };
}

export function addSession(slice: UsageSlice, session: SessionLike): void {
  const t = session.tokens;
  const input = t?.input ?? 0;
  const output = t?.output ?? 0;
  const reasoning = t?.reasoning ?? 0;
  const cache = (t?.cache.read ?? 0) + (t?.cache.write ?? 0);
  slice.sessions += 1;
  slice.cost += session.cost ?? 0;
  slice.tokens += input + output + reasoning;
  slice.input += input;
  slice.output += output;
  slice.reasoning += reasoning;
  slice.cache += cache;
  const key = modelKey(session);
  const entry = slice.byModel[key] ?? {
    cost: 0,
    tokens: 0,
    input: 0,
    output: 0,
    reasoning: 0,
    cache: 0,
    sessions: 0,
  };
  entry.sessions += 1;
  entry.cost += session.cost ?? 0;
  entry.tokens += input + output + reasoning;
  entry.input += input;
  entry.output += output;
  entry.reasoning += reasoning;
  entry.cache += cache;
  slice.byModel[key] = entry;
}

const DAY_MS = 86_400_000;

export function summarize(sessions: Array<SessionLike>, now = Date.now()): UsageSummary {
  const summary: UsageSummary = {
    today: emptySlice(),
    last24h: emptySlice(),
    last7d: emptySlice(),
    last30d: emptySlice(),
  };
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const todayMs = todayStart.getTime();
  for (const s of sessions) {
    const created = s.time?.created ?? 0;
    if (created > now) continue;
    if (created >= now - 30 * DAY_MS) addSession(summary.last30d, s);
    if (created >= now - 7 * DAY_MS) addSession(summary.last7d, s);
    if (created >= now - DAY_MS) addSession(summary.last24h, s);
    if (created >= todayMs) addSession(summary.today, s);
  }
  return summary;
}

export interface SessionListClient {
  list(input: { limit?: number; cursor?: string }): Promise<{
    data: Array<SessionInfo>;
    cursor: { next?: string | null };
  }>;
}

export async function listAllSessions(client: SessionListClient): Promise<Array<SessionInfo>> {
  const all: Array<SessionInfo> = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await client.list({ limit: 100, cursor });
    all.push(...page.data);
    const next = page.cursor.next ?? undefined;
    if (!next || page.data.length === 0) break;
    cursor = next;
  }
  return all;
}
