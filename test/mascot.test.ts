import { describe, expect, test } from "bun:test";
import { type MessageKey, translate } from "../gui/components/i18n.js";
import { MASCOT_VARIANTS, mascotStateFor } from "../gui/components/mascot.js";
import type { MascotState } from "../gui/components/state.js";
import type { Language } from "../gui/components/types.js";

const DONE_MS = 5_000;

describe("mascot state derivation", () => {
  const NOW = 1_000_000;
  test("idle when no session and no recent done", () => {
    expect(mascotStateFor(null, "idle", NOW, 0)).toBe("idle");
    expect(mascotStateFor({ busy: false, status: "idle" }, "idle", NOW, 0)).toBe("idle");
  });
  test("busy without messages is thinking, with messages is working", () => {
    expect(mascotStateFor({ busy: true, status: "busy" }, "idle", NOW, 0)).toBe("thinking");
    expect(
      mascotStateFor({ busy: true, status: "busy", messagesVersion: 2 }, "thinking", NOW, 0),
    ).toBe("working");
  });
  test("error and analyzing win over busy", () => {
    expect(mascotStateFor({ busy: true, status: "error" }, "working", NOW, 0)).toBe("error");
    expect(mascotStateFor({ busy: false, status: "waiting-permission" }, "idle", NOW, 0)).toBe(
      "analyzing",
    );
    expect(mascotStateFor({ busy: false, status: "waiting-question" }, "idle", NOW, 0)).toBe(
      "analyzing",
    );
  });
  test("busy to idle transitions through done, then back to idle", () => {
    expect(mascotStateFor({ busy: false, status: "idle" }, "working", NOW, NOW)).toBe("done");
    expect(mascotStateFor({ busy: false, status: "idle" }, "done", NOW + DONE_MS + 1, NOW)).toBe(
      "idle",
    );
    expect(mascotStateFor(null, "idle", NOW, NOW)).toBe("done");
  });
  test("idle to idle never shows done", () => {
    expect(mascotStateFor({ busy: false, status: "idle" }, "idle", NOW, 0)).toBe("idle");
  });
});

describe("mascot tooltip copy", () => {
  const states: ReadonlyArray<MascotState> = [
    "idle",
    "thinking",
    "working",
    "error",
    "done",
    "analyzing",
  ];
  test("three non-empty variants per state in both languages", () => {
    for (const language of ["en", "id"] as const satisfies ReadonlyArray<Language>) {
      for (const state of states) {
        for (let variant = 0; variant < MASCOT_VARIANTS; variant += 1) {
          const key = `mascot.${state}.${variant}` as MessageKey;
          expect(translate(language, key).length).toBeGreaterThan(0);
        }
      }
    }
  });
});
