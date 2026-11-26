import {
  ComposerPill,
  createKeyed,
  type MenuItem,
  MenuItem as MenuItemRegistry,
  Panel,
  type Plugin,
  Style,
  usePlugin,
} from "@opencode/plugin/gui";
import { Schema } from "effect";
import { createEffect, createSignal, onCleanup } from "solid-js";
import { pillLabel, pillTone, todaySpendLabel } from "../lib/view.js";
import { Kenari, SnapshotOutputSchema } from "../rpc.js";
import styles from "../styles/ockq.css?inline";
import type { Snapshot } from "../types/index.js";
import type { definition } from "./definition.js";
import { PanelView } from "./modules/panel/panel.jsx";
import { PopoverView } from "./modules/pill/popover.jsx";

const decodeSnapshot = Schema.decodeUnknownSync(SnapshotOutputSchema);

// ponytail: decoded Effect struct maps 1:1 to Snapshot by shallow spreads.
// plan.stats must be normalized to [] (never undefined) to satisfy Snapshot type.
function toSnapshot(data: typeof SnapshotOutputSchema.Type): Snapshot {
  return {
    usage: {
      today: { ...data.usage.today },
      last7d: { ...data.usage.last7d },
      last30d: { ...data.usage.last30d },
    },
    kenari: {
      ...data.kenari,
      plan: data.kenari.plan
        ? { ...data.kenari.plan, stats: [...(data.kenari.plan.stats ?? [])] }
        : undefined,
    },
    colors: { ...data.colors },
    modelColors: { ...data.modelColors },
    providerNames: { ...data.providerNames },
    errors: [...data.errors],
    fetchedAt: data.fetchedAt,
    refreshSeconds: data.refreshSeconds,
  };
}

function useSnapshot() {
  const ctx = usePlugin<typeof definition>();
  const [snapshot, setSnapshot] = createSignal<Snapshot | undefined>(undefined);
  const [error, setError] = createSignal<string | undefined>(undefined);
  const [tick, setTick] = createSignal(0);
  const refresh = () => setTick((n) => n + 1);

  createKeyed(
    () => ({ tick: tick(), server: ctx.sessions.current()?.server }),
    ({ server }) => {
      if (!server) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void (async () => {
        try {
          const raw = await server.client.rpc(Kenari).snapshot({}, { signal: controller.signal });
          const data = decodeSnapshot(raw);
          setSnapshot(toSnapshot(data));
          setError(data.errors[0]);
        } catch (err) {
          if (!controller.signal.aborted) {
            setError(err instanceof Error ? err.message : String(err));
          }
        }
      })();
    },
  );

  return { snapshot, error, refresh };
}

const pillTab = {
  id: "details",
  get title() {
    return "Quota";
  },
} as const;

export const setup: Plugin.Setup<typeof definition> = (ctx) => {
  const { snapshot, error, refresh } = useSnapshot();

  ctx.add(Style, styles);

  createEffect(() => {
    const seconds = snapshot()?.refreshSeconds ?? 300;
    const timer = setInterval(refresh, Math.max(60, seconds) * 1000);
    onCleanup(() => clearInterval(timer));
  });

  ctx.add(ComposerPill, {
    id: "quota",
    order: 999,
    show: (_input) => {
      const current = snapshot();
      const label = current ? pillLabel(current, current.kenari) : null;
      if (label?.text) {
        return { label: label.text, title: label.title, icon: "server", tone: pillTone(current) };
      }
      const spend = todaySpendLabel(current);
      return {
        label: current ? spend || ctx.t("kenari.loading") : ctx.t("kenari.loading"),
        title: current ? spend : undefined,
        icon: "dot-grid",
        tone: pillTone(current),
      };
    },
    menu: (input) => (
      <PopoverView
        snapshot={snapshot()}
        onRefresh={refresh}
        onOpenPanel={() => ctx.layout.open(`${ctx.id}:details`, input.session)}
      />
    ),
  });

  ctx.add(MenuItemRegistry, (): MenuItem => {
    const session = ctx.sessions.current();
    return {
      menu: "session.panel" as const,
      id: "quota",
      title: ctx.t("pill.open"),
      icon: "models",
      opened: session ? ctx.layout.state(`${ctx.id}:details`, session) !== "closed" : false,
      run: () => {
        if (session) void ctx.layout.open(`${ctx.id}:details`, session);
      },
    };
  });

  ctx.add(Panel, {
    id: "details",
    region: "side",
    list: (input) => (input.open.includes("details") ? [pillTab] : []),
    render: () => <PanelView snapshot={snapshot()} error={error()} />,
  });
};
