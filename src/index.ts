import { Plugin } from "@opencode/plugin";
import { configPath, loadConfig } from "./lib/config.js";
import { fetchKenari } from "./lib/kenari.js";
import { listAllSessions, summarize } from "./lib/usage.js";
import { Kenari } from "./rpc.js";

// ponytail: RPC output validation rejects present-but-undefined keys — JSON
// serialization drops them, so running through JSON.parse strips before validate.
function strip(value: unknown): Record<string, unknown> {
  return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
}

async function resolveProviderNames(
  listProviders: () => Promise<{ data: Array<{ id: string; name: string }> }>,
): Promise<Record<string, string>> {
  try {
    const { data } = await listProviders();
    const names: Record<string, string> = {};
    for (const p of data) if (p.id) names[p.id] = p.name || p.id;
    return names;
  } catch {
    return {};
  }
}

export default Plugin.define({
  id: "ockq",
  async setup(ctx) {
    const override = ctx.options.config;
    const path = configPath(typeof override === "string" ? override : undefined);
    await ctx.rpc.register(Kenari, {
      snapshot: async () => {
        const errors: Array<string> = [];
        try {
          const [config, sessions, providerNames] = await Promise.all([
            loadConfig(path),
            listAllSessions(ctx.session),
            resolveProviderNames(() => ctx.provider.list()),
          ]);
          const kenari = await fetchKenari(config);
          if (kenari.error) errors.push(`kenari: ${kenari.error}`);
          return {
            usage: strip(summarize(sessions)),
            kenari: strip(kenari),
            colors: config.colors ?? {},
            modelColors: config.modelColors ?? {},
            providerNames,
            errors,
            fetchedAt: Date.now(),
            refreshSeconds: config.refreshSeconds ?? 300,
          };
        } catch (err) {
          const message = err instanceof Error ? `config: ${err.message}` : "config: unreadable";
          return {
            usage: strip(summarize([])),
            kenari: strip({ error: message }),
            colors: {},
            modelColors: {},
            providerNames: {},
            errors: [message],
            fetchedAt: Date.now(),
            refreshSeconds: 300,
          };
        }
      },
    });
  },
});
