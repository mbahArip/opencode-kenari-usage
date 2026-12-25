import type { MascotState } from "./state";

/** Tooltip variants available per mascot state (`mascot.{state}.0..2`). */
export const MASCOT_VARIANTS = 3;

/** How long the `done` mascot shows after a run finishes, in milliseconds. */
export const MASCOT_DONE_MS = 5_000;

/** Minimal session surface the mascot derivation needs (host `Session` fits). */
export interface MascotSession {
  readonly busy: boolean;
  readonly status?: "idle" | "busy" | "waiting-permission" | "waiting-question" | "error";
  readonly messagesVersion?: number;
}

/**
 * Derives the mascot state from a session. `previous` is the last rendered
 * state so a busy→idle transition flashes `done`; `doneAt` is when that
 * transition happened and expires after `MASCOT_DONE_MS`.
 */
export function mascotStateFor(
  session: MascotSession | null,
  previous: MascotState,
  now: number,
  doneAt: number,
): MascotState {
  if (!session) return doneAt > 0 && now - doneAt < MASCOT_DONE_MS ? "done" : "idle";
  if (session.status === "error") return "error";
  if (session.status === "waiting-permission" || session.status === "waiting-question") {
    return "analyzing";
  }
  if (session.busy) return (session.messagesVersion ?? 0) > 0 ? "working" : "thinking";
  if (previous === "working" || previous === "thinking" || previous === "analyzing") return "done";
  return doneAt > 0 && now - doneAt < MASCOT_DONE_MS ? "done" : "idle";
}
