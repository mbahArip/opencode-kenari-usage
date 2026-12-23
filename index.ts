import { Plugin } from "@opencode/plugin";
import { Schema } from "effect";
import { applySettingsPatch, loadSettings, publicSettings, saveSettings } from "./lib/config.js";
import { fetchCatalog } from "./lib/kenari.js";
import { buildProvider } from "./lib/models.js";
import { buildSnapshot, type KenariData } from "./lib/payload.js";
import { createPoller, type Poller } from "./lib/poller.js";
import { listAllSessions, summarize } from "./lib/usage.js";
import { Ockq } from "./rpc.js";
import type { Settings } from "./types/config.js";
import { SettingsPatch } from "./types/config.js";

const EMPTY_DATA: KenariData = {
  usage: {},
  series: {},
  localUsage: summarize([]),
  errors: [],
  fetchedAt: 0,
  ready: false,
};

// ponytail: RPC output validation rejects present-but-undefined keys — JSON
// serialization drops them, so running through JSON.parse strips before validate.
function strip(value: unknown): Record<string, unknown> {
  return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
}

export default Plugin.define({
  id: "ockq",
  async setup(ctx) {
    let settings: Settings = await loadSettings(ctx.storage);
    let poller: Poller | undefined;
    let modelSyncTransform: { dispose(): Promise<void> } | undefined;

    const registration = await ctx.rpc.register(Ockq, {
      snapshot: async () => {
        const data = poller ? poller.getData() : EMPTY_DATA;
        return strip(buildSnapshot(settings, data));
      },
      getSettings: async () => publicSettings(settings),
      saveSettings: async (input) => {
        const patch = Schema.decodeUnknownSync(SettingsPatch)(input ?? {});
        const previousKey = settings.apiKey;
        settings = applySettingsPatch(settings, patch);
        await saveSettings(ctx.storage, settings);
        await registration.events.emit("dataChanged", { at: Date.now() });
        if (settings.apiKey !== previousKey) poller?.onSettingsChanged();
        return publicSettings(settings);
      },
      refresh: async () => {
        poller?.refreshNow();
        return { ok: true };
      },
      updateModels: async () => {
        const catalog = poller?.getData().catalog ?? (await fetchCatalog());
        const { info, models } = buildProvider(catalog, settings.apiKey);
        await modelSyncTransform?.dispose();
        modelSyncTransform = await ctx.provider.transform((editor) => {
          if (editor.get(info.id)) {
            editor.update(info.id, (provider) => {
              provider.name = info.name;
              provider.activation = info.activation;
              provider.package = info.package;
              provider.settings = info.settings;
            });
            editor.models.set(info.id, models);
          } else {
            editor.add({ info, models });
          }
        });
        await ctx.provider.reload();
        return { count: models.length };
      },
    });

    poller = createPoller({
      getSettings: () => settings,
      // refreshSnapshot catches its own errors; emit failures only log.
      onChanged: () => {
        void registration.events.emit("dataChanged", { at: Date.now() }).catch((err) => {
          console.warn("[ockq] dataChanged emit failed", err);
        });
      },
      onAlert: (alert) => {
        void registration.events
          .emit("quotaAlert", {
            window: alert.window,
            pct: alert.pct,
            tone: alert.tone,
          })
          .catch((err) => {
            console.warn("[ockq] quotaAlert emit failed", err);
          });
      },
      listSessions: () => listAllSessions(ctx.session),
    });

    const controller = new AbortController();
    let localTrigger: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      try {
        for await (const event of ctx.event.subscribe({
          types: ["session.usage.updated", "session.idle"],
          signal: controller.signal,
        })) {
          if (event.type !== "session.usage.updated" && event.type !== "session.idle") continue;
          if (localTrigger !== undefined) continue;
          localTrigger = setTimeout(() => {
            localTrigger = undefined;
            poller?.triggerLocal();
          }, 400);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          console.warn("[ockq] session event subscription ended", err);
        }
      }
    })();

    return () => {
      controller.abort();
      clearTimeout(localTrigger);
      poller?.stop();
    };
  },
});
