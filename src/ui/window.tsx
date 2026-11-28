import {
  ComposerPill,
  type ComposerPillView,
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
import { chartBucket, formatRupiah, kenariFailed, quotaTone } from "../lib/view.js";
import { Kenari, SnapshotOutputSchema } from "../rpc.js";
import styles from "../styles/ockq.css?inline";
import type { Snapshot } from "../types/index.js";
import type { definition } from "./definition.js";
import { PanelView } from "./modules/panel/panel.jsx";
import { PopoverView } from "./modules/pill/popover.jsx";

const decodeSnapshot = Schema.decodeUnknownSync(SnapshotOutputSchema);

// ponytail: decoded Effect struct maps 1:1 to Snapshot.
function toSnapshot(data: typeof SnapshotOutputSchema.Type): Snapshot {
  return {
    usage: data.usage,
    kenari: data.kenari,
    colors: data.colors,
    modelColors: data.modelColors,
    providerNames: data.providerNames,
    errors: data.errors,
    fetchedAt: data.fetchedAt,
    refreshSeconds: data.refreshSeconds,
  };
}

function useSnapshot() {
  const ctx = usePlugin<typeof definition>();
  const [snapshot, setSnapshot] = createSignal<Snapshot | undefined>(undefined);
  const [error, setError] = createSignal<string | undefined>(undefined);
  const [tick, setTick] = createSignal(0);
  const [now, setNow] = createSignal(Date.now());
  const [firstLoad, setFirstLoad] = createSignal<boolean>(false);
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
          setFirstLoad(true);
        } catch (err) {
          if (!controller.signal.aborted) {
            setError(err instanceof Error ? err.message : String(err));
          }
        }
      })();
    },
  );

  // The countdown stays fresh between snapshot polls.
  createEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    onCleanup(() => clearInterval(timer));
  });

  return { snapshot, error, now, refresh, firstLoad };
}

const pillTab = {
  id: "details",
  get title() {
    return "Quota";
  },
} as const;

export const setup: Plugin.Setup<typeof definition> = (ctx) => {
  const { snapshot, error, now, refresh, firstLoad } = useSnapshot();

  ctx.add(Style, styles);

  const windowPill = (which: "week" | "month", label: string) => {
    const current = snapshot();
    if (!current || !firstLoad) {
      return { label, title: ctx.t("kenari.loading"), icon: ctx.icons.loader };
    }
    const window = current.kenari.plan?.windows[which];
    if (!window) return undefined;
    const bucket = chartBucket(window.usedFrac);
    const used = Math.round(window.usedFrac * 100);
    return {
      label: `${label} (${used}%)`,
      title: `${label} · ${used}% ${ctx.t("kenari.used")} · ${formatRupiah(window.remainingRp)} ${ctx.t("kenari.left")}`,
      tone: quotaTone(window.usedFrac),
      icon: bucket === undefined ? ctx.icons.loader : ctx.icons[`chart${bucket}`],
    };
  };

  createEffect(() => {
    const seconds = snapshot()?.refreshSeconds ?? 300;
    const timer = setInterval(refresh, Math.max(60, seconds) * 1000);
    onCleanup(() => clearInterval(timer));
  });

  ctx.add(ComposerPill, {
    id: "quota-week",
    order: 998,
    show: () => windowPill("week", ctx.t("kenari.weekly")),
  });

  ctx.add(ComposerPill, {
    id: "quota-month",
    order: 999,
    show: () => windowPill("month", ctx.t("kenari.monthly")),
  });

  ctx.add(ComposerPill, {
    id: "quota-detail",
    order: 997,
    show: (): ComposerPillView | undefined => {
      const view = snapshot();
      const message = view ? (kenariFailed(view.kenari) ? view.kenari.error : undefined) : error();
      return {
        label: ctx.t("pill.usageDetail"),
        title: message ?? "Kenari usage",
        tone: message ? "danger" : undefined,
        icon: ctx.icons.kenari,
      };
    },
    menu: (input) => (
      <PopoverView
        snapshot={snapshot}
        error={error}
        now={now}
        onRefresh={refresh}
        onOpenPanel={() => {
          void ctx.layout.open(`${ctx.id}:details`, input.session);
          input.close();
        }}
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
