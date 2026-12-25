import type { Schema } from "effect";
import type { NoticeState, SystemNotice } from "../types/snapshot.js";
import type { SettingsStore } from "./config.js";

const NOTIFICATIONS_KEY = "notifications";
const RETENTION_MS = 7 * 86_400_000;
const MAX_HISTORY = 50;

export const EMPTY_NOTICES: NoticeState = { active: [], history: [], lastSeenAt: 0 };

export type ErrorEntry = readonly [key: string, message: string];

function isNotice(value: unknown): value is SystemNotice {
  if (typeof value !== "object" || value === null) return false;
  if (!("id" in value) || typeof value.id !== "string") return false;
  if (!("key" in value) || typeof value.key !== "string") return false;
  if (!("message" in value) || typeof value.message !== "string") return false;
  if (!("at" in value) || typeof value.at !== "number") return false;
  if (
    "resolvedAt" in value &&
    value.resolvedAt !== undefined &&
    typeof value.resolvedAt !== "number"
  ) {
    return false;
  }
  return true;
}

function readNoticeList(value: unknown): ReadonlyArray<SystemNotice> {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!isNotice(item)) return [];
    return [
      item.resolvedAt === undefined
        ? { id: item.id, key: item.key, message: item.message, at: item.at }
        : {
            id: item.id,
            key: item.key,
            message: item.message,
            at: item.at,
            resolvedAt: item.resolvedAt,
          },
    ];
  });
}

export function parseNotices(raw: unknown): NoticeState {
  if (typeof raw !== "object" || raw === null) return EMPTY_NOTICES;
  // Rate-limit notices were retired; drop any legacy entries on read.
  const active =
    "active" in raw
      ? readNoticeList(raw.active).filter((notice) => !notice.key.startsWith("ratelimit:"))
      : [];
  const history =
    "history" in raw
      ? readNoticeList(raw.history).filter((notice) => !notice.key.startsWith("ratelimit:"))
      : [];
  const lastSeenAt = "lastSeenAt" in raw && typeof raw.lastSeenAt === "number" ? raw.lastSeenAt : 0;
  return { active, history, lastSeenAt };
}

function prune(history: ReadonlyArray<SystemNotice>, now: number): SystemNotice[] {
  const cutoff = now - RETENTION_MS;
  return history
    .filter((notice) => (notice.resolvedAt ?? notice.at) >= cutoff)
    .sort((a, b) => (b.resolvedAt ?? b.at) - (a.resolvedAt ?? a.at))
    .slice(0, MAX_HISTORY);
}

function sameNotice(a: SystemNotice, b: SystemNotice): boolean {
  return a.id === b.id && a.message === b.message && a.at === b.at && a.resolvedAt === b.resolvedAt;
}

function sameList(a: ReadonlyArray<SystemNotice>, b: ReadonlyArray<SystemNotice>): boolean {
  if (a.length !== b.length) return false;
  return a.every((notice, index) => {
    const other = b[index];
    return other !== undefined && sameNotice(notice, other);
  });
}

/**
 * Applies the current set of active errors to the notice state. Errors still
 * present stay in `active`; errors that disappear move to `history` with a
 * `resolvedAt`; new errors start a fresh active notice. Returns `previous`
 * untouched when nothing changed so callers can skip persistence.
 */
export function reconcileNotices(
  previous: NoticeState,
  errors: ReadonlyArray<ErrorEntry>,
  now: number,
): NoticeState {
  const present = new Map(errors);
  const active: SystemNotice[] = [];
  const resolved: SystemNotice[] = [];

  for (const notice of previous.active) {
    const message = present.get(notice.key);
    if (message !== undefined) {
      active.push(message === notice.message ? notice : { ...notice, message });
      present.delete(notice.key);
    } else {
      resolved.push({ ...notice, resolvedAt: now });
    }
  }
  for (const [key, message] of present) {
    active.push({ id: `${key}:${now}`, key, message, at: now });
  }

  const history = prune([...resolved, ...previous.history], now);
  if (sameList(active, previous.active) && sameList(history, previous.history)) {
    return previous;
  }
  return { active, history, lastSeenAt: previous.lastSeenAt };
}

/** Records a one-off notice that has no "active" phase (e.g. a failed model sync). */
export function recordNotice(
  previous: NoticeState,
  key: string,
  message: string,
  now: number,
): NoticeState {
  const notice: SystemNotice = { id: `${key}:${now}`, key, message, at: now, resolvedAt: now };
  return { ...previous, history: prune([notice, ...previous.history], now) };
}

export function markNoticesSeen(previous: NoticeState, now: number): NoticeState {
  return previous.lastSeenAt >= now ? previous : { ...previous, lastSeenAt: now };
}

function noticeJson(notice: SystemNotice): Schema.Json {
  return {
    id: notice.id,
    key: notice.key,
    message: notice.message,
    at: notice.at,
    ...(notice.resolvedAt === undefined ? {} : { resolvedAt: notice.resolvedAt }),
  };
}

export async function loadNotices(storage: SettingsStore): Promise<NoticeState> {
  return parseNotices(await storage.get(NOTIFICATIONS_KEY));
}

export async function saveNotices(storage: SettingsStore, state: NoticeState): Promise<void> {
  await storage.set(NOTIFICATIONS_KEY, {
    active: state.active.map(noticeJson),
    history: state.history.map(noticeJson),
    lastSeenAt: state.lastSeenAt,
  });
}
