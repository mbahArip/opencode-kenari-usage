import ui from "@opencode/ui";
import { hasKenariData, kenariImage, paceDescription, resetNode } from "../components/components";
import { formatElapsed, formatTokens } from "../components/format";
import type { MessageKey } from "../components/i18n";
import type { AppContext } from "../components/state";
import type { UsagePoint, UsageRange, WindowPayload } from "../components/types";

const RANGES: ReadonlyArray<UsageRange> = ["today", "24h", "7d", "30d"];
const RANGE_KEYS: Record<UsageRange, MessageKey> = {
  today: "range.today",
  "24h": "range.24h",
  "7d": "range.7d",
  "30d": "range.30d",
};
const QUOTA_LABELS: Record<"week" | "month", MessageKey> = {
  week: "quota.weekly",
  month: "quota.monthly",
};

function isUsageRange(value: string | undefined): value is UsageRange {
  return value !== undefined && RANGES.includes(value as UsageRange);
}

function stat(label: string, value: string): UiNode {
  return ui.col({ gap: 1, grow: 1, minW: 88 }, [
    ui.text(label, { size: 11, color: "text-weak" }),
    ui.text(value, { size: 13, weight: "medium", color: "text-strong", tabular: true }),
  ]);
}

function chartLabel(app: AppContext, point: UsagePoint, hourly: boolean): string {
  if (hourly && point.at !== undefined) return app.i18n.Date(point.at, "time");
  return point.label;
}

function quotaSection(app: AppContext, labelKey: MessageKey, window: WindowPayload): UiNode {
  const children: UiNode[] = [
    ui.row({ align: "center", justify: "between", gap: 8, w: "full" }, [
      ui.text(app.t(labelKey), { size: 13, weight: "semibold", color: "text-strong" }),
      ui.text(app.t("quota.used", { pct: window.usedPct }), {
        size: 12,
        color: "text-weak",
        tabular: true,
      }),
    ]),
    ui.progressBar({
      value: window.usedPct,
      max: 100,
      tone: window.tone,
      height: 6,
      w: "full",
      label: app.t(labelKey),
    }),
    ui.row({ align: "center", justify: "between", gap: 8, w: "full" }, [
      ui.text(app.t("quota.left", { amount: app.money(window.remainingRp) }), {
        size: 11,
        color: "text-weaker",
      }),
      resetNode(app, window.resetsAt),
    ]),
  ];
  if (window.pace) {
    const pace = paceDescription(app, window.pace, window.resetsAt);
    children.push(ui.text(pace.text, { size: 12, color: pace.color }));
    if (pace.daily) {
      children.push(ui.text(pace.daily, { size: 11, color: pace.color, opacity: 0.85 }));
    }
  }
  return ui.col({ gap: 5, w: "full" }, children);
}

function stateColumn(children: UiNode[]): UiNode {
  return ui.col({ align: "center", justify: "center", gap: 8, pad: 16, w: "full" }, children);
}

function loadingColumn(app: AppContext): UiNode {
  return ui.col({ gap: 10, w: "full" }, [
    ui.row({ align: "center", gap: 8, w: "full" }, [
      kenariImage(20),
      ui.text(app.t("popover.title"), { size: 14, weight: "semibold", grow: 1 }),
    ]),
    stateColumn([ui.loader(), ui.text(app.t("loading"), { size: 12, color: "text-weak" })]),
  ]);
}

function errorColumn(app: AppContext, message: string, missingKey: boolean): UiNode {
  const children: UiNode[] = [
    ui.icon("circle-exclamation", { size: 22, tone: "warning" }),
    ui.text(app.t(missingKey ? "error.noKey" : "error.title"), {
      size: 13,
      weight: "medium",
      color: "text-strong",
    }),
  ];
  if (!missingKey) {
    children.push(
      ui.text(message, { size: 11, color: "text-weak", textAlign: "center", maxLines: 3 }),
    );
  }
  children.push(
    missingKey
      ? ui.button({
          text: app.t("error.openSettings"),
          icon: "settings-gear",
          variant: "neutral",
          size: "small",
          onPress: () => app.layout.OpenSettings("ockq"),
        })
      : ui.button({
          text: app.t("error.retry"),
          icon: "outline-rotate-clockwise",
          variant: "neutral",
          size: "small",
          onPress: () => app.refresh(),
        }),
  );
  return ui.col({ gap: 10, w: "full" }, [
    ui.row({ align: "center", gap: 8, w: "full" }, [
      kenariImage(20),
      ui.text(app.t("popover.title"), { size: 14, weight: "semibold", grow: 1 }),
    ]),
    stateColumn(children),
  ]);
}

export function renderPopover(view: View, app: AppContext): UiNode {
  const snapshot = app.snapshot();
  if (!snapshot?.ready) return loadingColumn(app);
  if (!snapshot.settings.hasApiKey) return errorColumn(app, "", true);
  if (!hasKenariData(snapshot)) {
    return errorColumn(app, snapshot.errors[0] ?? app.t("error.title"), false);
  }

  const t = app.t;
  const range = app.uiState.popoverRange;
  const usage = snapshot.usage[range];
  const plan = snapshot.plan;
  const series = snapshot.series[range];
  const hourly = range === "today" || range === "24h";

  const children: UiNode[] = [];

  // Head: live mark, title, range picker
  children.push(
    ui.row({ align: "center", gap: 8, w: "full" }, [
      kenariImage(20),
      ui.text(t("popover.title"), { size: 14, weight: "semibold", grow: 1 }),
      ui.select({
        value: range,
        options: RANGES.map((value) => ({ value, label: t(RANGE_KEYS[value]) })),
        label: t("popover.range"),
        help: t("popover.range"),
        w: 116,
        onChange: view.Handler((event) => {
          if (isUsageRange(event.value)) {
            app.uiState.popoverRange = event.value;
            app.fireUi();
          }
        }),
      }),
    ]),
  );

  // Plan header
  if (plan?.name) {
    const endsAt = plan.endsAt;
    const endsMs = endsAt ? Date.parse(endsAt) - app.now() : Number.NaN;
    children.push(
      ui.col({ gap: 1, w: "full" }, [
        ui.text(plan.name, { size: 15, weight: "semibold", color: "text-strong" }),
        ...(Number.isFinite(endsMs) && endsMs > 0
          ? [
              ui.text(t("plan.expiresIn", { when: formatElapsed(endsMs, app.language()) }), {
                size: 11,
                color: "text-weak",
              }),
            ]
          : []),
      ]),
    );
  } else {
    children.push(ui.text(t("plan.none"), { size: 13, color: "text-weak" }));
  }

  // Balance
  if (snapshot.balance) {
    children.push(
      ui.text(t("quota.balance", { amount: app.money(snapshot.balance.availableRp) }), {
        size: 11,
        color: "text-weaker",
      }),
    );
  }

  // Stats for the chosen range
  const inputTokens = usage?.input ?? 0;
  const cachedTokens = usage?.cached ?? 0;
  const cacheHit = inputTokens > 0 ? `${Math.round((cachedTokens / inputTokens) * 100)}%` : "0%";
  children.push(
    ui.row({ gap: 8, wrap: true, w: "full" }, [
      stat(t("stats.requests"), String(usage?.requests ?? 0)),
      stat(t("stats.tokens"), formatTokens(usage?.tokens ?? 0)),
      stat(t("stats.cacheHit"), cacheHit),
      stat(t("stats.price"), app.money(usage?.costRp ?? 0)),
      stat(
        t("stats.saved"),
        app.money(Math.max(0, (usage?.catalogRp ?? 0) - (usage?.costRp ?? 0))),
      ),
    ]),
  );

  // Usage chart
  if (series && series.length > 0) {
    children.push(
      ui.chart({
        kind: "bar",
        labels: series.map((point) => chartLabel(app, point, hourly)),
        series: [{ name: t("usage.chart"), values: series.map((point) => point.requests) }],
        height: 72,
        w: "full",
        label: t("usage.chart"),
      }),
    );
  } else {
    children.push(
      ui.row({ align: "center", justify: "center", gap: 6, pad: 12 }, [
        ui.icon("warning", { size: 14, color: "text-weaker" }),
        ui.text(t("usage.noData"), { size: 12, color: "text-weaker" }),
      ]),
    );
  }

  // Quota sections
  if (plan?.windows.week || plan?.windows.month) {
    children.push(ui.divider({ w: "full" }));
    if (plan.windows.week) {
      children.push(quotaSection(app, QUOTA_LABELS.week, plan.windows.week));
    }
    if (plan.windows.month) {
      children.push(quotaSection(app, QUOTA_LABELS.month, plan.windows.month));
    }
  }

  // Partial-failure note
  if (snapshot.errors.length > 0) {
    children.push(
      ui.row({ align: "center", gap: 6, w: "full" }, [
        ui.icon("warning", { size: 12, tone: "warning" }),
        ui.text(snapshot.errors[0] ?? "", { size: 11, color: "status-warning", truncate: true }),
      ]),
    );
  }

  // Links
  children.push(
    ui.row({ gap: 8, w: "full" }, [
      ui.button({
        text: t("links.github"),
        icon: "github",
        variant: "neutral",
        size: "small",
        grow: 1,
        onPress: () => app.system.OpenExternal("https://github.com/mbahArip/opencode-kenari-usage"),
      }),
      ui.button({
        text: t("links.dashboard"),
        icon: "globe",
        variant: "neutral",
        size: "small",
        grow: 1,
        onPress: () => app.system.OpenExternal("https://kenari.id/overview"),
      }),
    ]),
  );

  return ui.col({ gap: 10, w: "full", maxH: 560, scrollY: true }, children);
}
