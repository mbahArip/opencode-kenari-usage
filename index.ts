import { Plugin } from "@opencode/plugin";
import { Schema } from "effect";
import { loadCatalogCache, saveCatalogCache } from "./lib/catalog-cache.js";
import { applySettingsPatch, loadSettings, publicSettings, saveSettings } from "./lib/config.js";
import { fetchCatalog } from "./lib/kenari.js";
import { buildProvider, mergeModels } from "./lib/models.js";
import {
  loadNotices,
  markNoticesSeen,
  reconcileNotices,
  recordNotice,
  saveNotices,
} from "./lib/notifications.js";
import { buildSnapshot, type KenariData } from "./lib/payload.js";
import { createPoller, type Poller } from "./lib/poller.js";
import { loadSeriesCache, saveSeriesCache } from "./lib/series-cache.js";
import { listAllSessions, summarize } from "./lib/usage.js";
import { Ocku } from "./rpc.js";
import type { Settings } from "./types/config.js";
import { SettingsPatch } from "./types/config.js";
import type { NoticeState } from "./types/index.js";

const EMPTY_DATA: KenariData = {
  usage: {},
  series: {},
  localUsage: summarize([]),
  errors: [],
  fetchedAt: 0,
  quotaFetchedAt: 0,
  usageSyncedAt: 0,
  seriesFetchedAt: 0,
  ready: false,
};

// ponytail: RPC output validation rejects present-but-undefined keys — JSON
// serialization drops them, so running through JSON.parse strips before validate.
function strip(value: unknown): Record<string, unknown> {
  return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
}

async function readPluginVersion(): Promise<string> {
  try {
    const text = await Bun.file(new URL("./package.json", import.meta.url)).text();
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === "object" && parsed !== null && "version" in parsed) {
      return typeof parsed.version === "string" ? parsed.version : "";
    }
  } catch (err) {
    console.warn("[ocku] could not read package version", err);
  }
  return "";
}

export default Plugin.define({
  id: "ocku",
  async setup(ctx) {
    let settings: Settings = await loadSettings(ctx.storage);
    let notices: NoticeState = await loadNotices(ctx.storage);
    const catalogCache = await loadCatalogCache(ctx.storage);
    const seriesCache = await loadSeriesCache(ctx.storage);
    let poller: Poller | undefined;
    const version = await readPluginVersion();
    let modelSyncTransform: { dispose(): Promise<void> } | undefined;

    async function persistNotices(next: NoticeState): Promise<void> {
      notices = next;
      await saveNotices(ctx.storage, next);
      await registration.events.emit("dataChanged", { at: Date.now() });
    }

    const registration = await ctx.rpc.register(Ocku, {
      snapshot: async () => {
        const data = poller ? poller.getData() : EMPTY_DATA;
        return strip(buildSnapshot(settings, { ...data, notices, version }));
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
        if (poller) await poller.refreshNow();
        return { ok: true };
      },
      updateModels: async () => {
        try {
          const catalog = poller?.getData().catalog ?? (await fetchCatalog());
          const { info, models } = buildProvider(catalog, settings.apiKey);
          await modelSyncTransform?.dispose();
          modelSyncTransform = await ctx.provider.transform((editor) => {
            const existing = editor.get(info.id);
            if (existing) {
              editor.update(info.id, (provider) => {
                provider.name = info.name;
                provider.activation = info.activation;
                provider.package = info.package;
                provider.settings = info.settings;
              });
              editor.models.set(info.id, mergeModels(models, existing.models));
            } else {
              editor.add({ info, models });
            }
          });
          await ctx.provider.reload();
          return { count: models.length };
        } catch (err) {
          const detail = err instanceof Error ? err.message : String(err);
          await persistNotices(
            recordNotice(notices, "updateModels", `Could not update models: ${detail}`, Date.now()),
          );
          throw err;
        }
      },
      markNotificationsSeen: async () => {
        const next = markNoticesSeen(notices, Date.now());
        if (next !== notices) await persistNotices(next);
        return { ok: true };
      },
    });

    poller = createPoller({
      getSettings: () => settings,
      // refreshSnapshot catches its own errors; emit failures only log.
      onChanged: () => {
        void registration.events.emit("dataChanged", { at: Date.now() }).catch((err) => {
          console.warn("[ocku] dataChanged emit failed", err);
        });
      },
      onErrors: (errors) => {
        const next = reconcileNotices(notices, errors, Date.now());
        if (next === notices) return;
        void persistNotices(next).catch((err) => {
          console.warn("[ocku] notice persist failed", err);
        });
      },
      initialCatalog: catalogCache?.data,
      onCatalog: (catalog, at) => {
        void saveCatalogCache(ctx.storage, { fetchedAt: at, data: catalog }).catch((err) => {
          console.warn("[ocku] catalog cache persist failed", err);
        });
      },
      initialSeries: seriesCache?.data,
      initialSeriesFetchedAt: seriesCache?.fetchedAt,
      onSeries: (series, at) => {
        void saveSeriesCache(ctx.storage, { fetchedAt: at, data: series }).catch((err) => {
          console.warn("[ocku] series cache persist failed", err);
        });
      },
      listSessions: () => listAllSessions(ctx.session),
    });

    const controller = new AbortController();
    let localTrigger: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      try {
        for await (const _event of ctx.event.subscribe({
          types: [
            "session.usage.updated",
            "session.idle",
            "session.execution.succeeded",
            "session.execution.failed",
            "session.execution.interrupted",
          ],
          signal: controller.signal,
        })) {
          if (localTrigger === undefined) {
            localTrigger = setTimeout(() => {
              localTrigger = undefined;
              poller?.triggerLocal();
            }, 150);
          }
          poller?.triggerQuota();
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          console.warn("[ocku] session event subscription ended", err);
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
