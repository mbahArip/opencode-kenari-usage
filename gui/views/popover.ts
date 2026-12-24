import ui from "@opencode/ui";
import {
  Header,
  hasKenariData,
  quotaFillFraction,
  quotaFillPct,
  resetNode,
  SIZE,
  TEXTSIZE,
} from "../components/components";
import { formatElapsed, formatTokens } from "../components/format";
import type { MessageKey } from "../components/i18n";
import type { AppContext } from "../components/state";
import type { UsageRange, WindowPayload } from "../components/types";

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
  return ui.col(
    {
      gap: SIZE.xs,
      grow: 1,
      pad: SIZE.default,
      fill: "surface-hover",
      radius: SIZE.default,
      raise: true,
      shadow: "raised",
    },
    [
      ui.text(label, { size: TEXTSIZE.default, color: "text-weak" }),
      ui.text(value, {
        size: TEXTSIZE.xl,
        weight: "medium",
        color: "text-strong",
        tabular: true,
        textAlign: "end",
      }),
    ],
  );
}

// function chartLabel(app: AppContext, point: UsagePoint, hourly: boolean): string {
//   if (hourly && point.at !== undefined) return app.i18n.Date(point.at, "time");
//   return point.label;
// }

function quotaSection(app: AppContext, labelKey: MessageKey, window: WindowPayload): UiNode {
  const direction = app.snapshot()?.settings.indicatorDirection ?? "remaining";
  const quota: UiNode[] = [
    ui.frame(
      {
        direction: "col",
        pad: SIZE.default,
        gap: SIZE.sm,
      },
      [
        ui.row({ align: "center", justify: "between", gap: SIZE.default, w: "full" }, [
          ui.text(app.t(labelKey), { size: TEXTSIZE.lg, weight: "semibold", color: "text-strong" }),
          ui.text(
            app.t(direction === "remaining" ? "quota.remainingPct" : "quota.used", {
              pct: quotaFillPct(direction, window.usedPct),
            }),
            {
              size: TEXTSIZE.default,
              color: "text-weak",
              tabular: true,
            },
          ),
        ]),
        ui.progressBar({
          value: quotaFillFraction(direction, window.usedFrac),
          max: 1,
          tone: window.tone,
          height: SIZE.sm,
          w: "full",
          label: app.t(labelKey),
        }),
        ui.row({ align: "center", justify: "between", gap: SIZE.default, w: "full" }, [
          ui.text(app.t("quota.left", { amount: app.money(window.remainingRp) }), {
            size: TEXTSIZE.default,
            color: "text-weaker",
          }),
          resetNode(app, window.resetsAt),
        ]),
      ],
    ),
  ];

  if (window.pace) {
    const pace = window.pace;
    const tone: "neutral" | "accent" | "subtle" | "warning" | "danger" | "success" =
      pace.status === "on-track"
        ? "success"
        : pace.status === "tight"
          ? "warning"
          : pace.status === "will-exceed" || pace.status === "limit-reached"
            ? "danger"
            : "neutral";

    if (
      pace.status === "insufficient-data" ||
      pace.status === "window-ended" ||
      pace.status === "limit-reached"
    ) {
      let message: string;
      if (pace.status === "insufficient-data") {
        message = app.t("pace.insufficient");
      } else if (pace.status === "window-ended") {
        message = app.t("pace.windowEnded");
      } else {
        const ms = window.resetsAt ? Date.parse(window.resetsAt) - app.now() : Number.NaN;
        const when =
          Number.isFinite(ms) && ms > 1000
            ? formatElapsed(ms, app.language())
            : app.t("duration.now");
        message = app.t("pace.limitReached", { when });
      }

      quota.push(
        ui.divider(),
        ui.frame(
          {
            direction: "row",
            align: "center",
            justify: "between",
            pad: SIZE.default,
            gap: SIZE.default,
            w: "full",
          },
          [
            ui.text(app.t("pace.title"), {
              size: TEXTSIZE.lg,
              weight: "medium",
              color: "text-strong",
            }),
            ui.badge({ text: message, variant: tone }),
          ],
        ),
      );
    } else {
      let base: string;
      if (pace.status === "on-track") {
        base = app.t("pace.onTrack");
      } else if (pace.status === "tight") {
        base = app.t("pace.tight");
      } else {
        base = app.t("pace.willExceed");
      }
      const label = pace.stale
        ? app.t("pace.withStale", { text: base, stale: app.t("pace.stale") })
        : base;
      const current =
        pace.currentDailyPct === undefined
          ? "—"
          : app.t("pace.perDay", { pct: pace.currentDailyPct.toFixed(app.pacePrecision()) });
      const safe =
        pace.safeDailyPct === undefined
          ? "—"
          : app.t("pace.perDay", { pct: pace.safeDailyPct.toFixed(app.pacePrecision()) });

      quota.push(
        ui.divider(),
        ui.frame(
          {
            direction: "col",
            pad: SIZE.default,
            gap: SIZE.sm,
          },
          [
            ui.text(app.t("pace.title"), {
              size: TEXTSIZE.lg,
              weight: "medium",
              color: "text-strong",
            }),
            ui.frame(
              {
                direction: "row",
                cols: 3,
                gap: SIZE.sm,
              },
              [
                ui.col({ gap: SIZE.xs }, [
                  ui.text(app.t("pace.currentRate"), { size: TEXTSIZE.sm, color: "text-weak" }),
                  ui.text(current, { size: TEXTSIZE.lg }),
                ]),
                ui.col({ gap: SIZE.xs }, [
                  ui.text(app.t("pace.safeRate"), { size: TEXTSIZE.sm, color: "text-weak" }),
                  ui.text(safe, { size: TEXTSIZE.lg }),
                ]),
                ui.col({ gap: SIZE.xs }, [
                  ui.text(app.t("pace.projection"), { size: TEXTSIZE.sm, color: "text-weak" }),
                  ui.badge({ text: label, variant: tone }),
                ]),
              ],
            ),
          ],
        ),
      );
    }
  }

  return ui.col(
    {
      w: "full",
      fill: "surface-hover",
      radius: SIZE.default,
      raise: true,
      shadow: "raised",
    },
    quota,
  );
}

function stateColumn(children: UiNode[]): UiNode {
  return ui.col(
    {
      align: "center",
      justify: "center",
      gap: SIZE.default,
      py: SIZE["2xl"],
      px: SIZE.default,
      w: "full",
    },
    children,
  );
}

function loadingColumn(app: AppContext): UiNode {
  return ui.col({}, [
    ui.row({ gap: SIZE.default, w: "full", pad: SIZE.default }, [Header(app)]),
    ui.divider(),
    ui.col({ gap: SIZE.default, w: "full", pad: SIZE.default }, [
      stateColumn([ui.loader(), ui.text(app.t("loading"), { size: 12, color: "text-weak" })]),
    ]),
  ]);
}

function errorColumn(app: AppContext, message: string, missingKey: boolean): UiNode {
  const children: UiNode[] = [
    ui.icon("circle-exclamation", {
      size: TEXTSIZE["4xl"],
      tone: missingKey ? "warning" : "danger",
    }),
    ui.text(app.t(missingKey ? "error.noKey" : "error.title"), {
      size: TEXTSIZE.default,
      weight: "medium",
      color: "text-strong",
      textAlign: "center",
    }),
  ];
  if (!missingKey) {
    children.push(
      ui.text(message.length ? message : app.t("error.fallbackMessage"), {
        size: TEXTSIZE.sm,
        color: "text-weak",
        textAlign: "center",
        maxLines: 3,
      }),
    );
  }
  children.push(
    missingKey
      ? ui.button({
          text: app.t("error.openSettings"),
          icon: "settings-gear",
          variant: "neutral",
          size: "small",
          mt: SIZE.sm,
          w: "full",
          onPress: () => app.layout.OpenSettings("ockq"),
        })
      : ui.button({
          text: app.t("error.retry"),
          icon: "outline-rotate-clockwise",
          variant: "neutral",
          size: "small",
          mt: SIZE.sm,
          w: "full",
          onPress: () => app.refresh(),
        }),
  );
  return ui.col({}, [
    ui.row({ gap: SIZE.default, w: "full", pad: SIZE.default }, [Header(app)]),
    ui.divider(),
    ui.col({ gap: SIZE.default, w: "full", pad: SIZE.default }, [stateColumn(children)]),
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
  // const series = snapshot.series[range];
  // const hourly = range === "today" || range === "24h";

  const children: UiNode[] = [];
  const balance: UiNode[] = [
    ...(snapshot.balance
      ? [
          ui.col({ align: "end", justify: "end", gap: SIZE["2xs"] }, [
            ui.text(t("quota.balance", { amount: app.money(snapshot.balance.availableRp) }), {
              size: TEXTSIZE.sm,
              weight: "medium",
              color: "text-weak",
            }),
            ui.text(app.money(snapshot.balance.availableRp), {
              size: TEXTSIZE.lg,
              weight: "semibold",
              color: "text-base",
            }),
          ]),
        ]
      : []),
  ];

  // Plan header
  if (plan?.name) {
    const endsAt = plan.endsAt;
    const endsMs = endsAt ? Date.parse(endsAt) - app.now() : Number.NaN;
    const dayMs = 1_000 * 60 * 60 * 24;
    // Since plan is monthly, can separate to last 3 days, last 7 days, and rest
    const expireColor: Color =
      endsMs < 3 * dayMs // Includes expired (< 0) and last 3 days
        ? "status-danger"
        : endsMs < 7 * dayMs // Between 3 and 7 days
          ? "status-warning"
          : "status-success";

    children.push(
      ui.col({}, [
        ui.row({ align: "center", justify: "between", gap: SIZE.default }, [
          ui.col({ align: "start", justify: "start", gap: SIZE["2xs"] }, [
            ui.text(plan.name, { size: TEXTSIZE["4xl"], weight: "bold", color: "text-strong" }),
          ]),
          ...balance,
        ]),

        ...(Number.isFinite(endsMs) && endsMs > 0
          ? [
              ui.row({ align: "center", gap: SIZE.xs }, [
                ui.text(t("plan.expiresIn"), {
                  size: TEXTSIZE.default,
                  color: "text-weak",
                  weight: "regular",
                }),

                ui.text(formatElapsed(endsMs, app.language()), {
                  size: TEXTSIZE.default,
                  color: expireColor,
                  weight: "semibold",
                }),
              ]),
            ]
          : []),
      ]),
    );
  } else {
    children.push(
      ui.row({ align: "center", justify: "between", gap: SIZE.default }, [
        ui.col({ align: "start", justify: "start", gap: SIZE["2xs"], h: TEXTSIZE["4xl"] }, [
          ui.text(t("plan.none"), { size: TEXTSIZE["2xl"], weight: "bold", color: "text-weak" }),
        ]),
        ...balance,
      ]),
    );
  }

  // Stats for the chosen range
  const inputTokens = usage?.input ?? 0;
  const cachedTokens = usage?.cached ?? 0;
  const cacheHit = inputTokens > 0 ? `${Math.round((cachedTokens / inputTokens) * 100)}%` : "0%";
  children.push(
    ui.col({ gap: SIZE.default }, [
      ui.row(
        {
          gap: SIZE.default,
          w: "full",
          justify: "between",
          align: "center",
        },
        [
          ui.text("Usage", {
            size: TEXTSIZE.xl,
            weight: "semibold",
          }),
          ui.button({
            text: app.t("usage.detailed"),
            size: "small",
            variant: "ghost-muted",
            onPress: () => {
              app.layout.OpenPanel("kenari");
            },
          }),
        ],
      ),
      ui.row({ gap: SIZE.default, wrap: true, w: "full", cols: 3 }, [
        stat(t("stats.requests"), String(usage?.requests ?? 0)),
        stat(t("stats.tokens"), formatTokens(usage?.tokens ?? 0)),
        stat(t("stats.cacheHit"), cacheHit),
      ]),
      ui.row({ gap: SIZE.default, wrap: true, w: "full", cols: 2 }, [
        stat(t("stats.price"), app.money(usage?.costRp ?? 0)),
        stat(
          t("stats.saved"),
          app.money(Math.max(0, (usage?.catalogRp ?? 0) - (usage?.costRp ?? 0))),
        ),
      ]),
    ]),
  );

  // // Usage chart
  // if (series && series.length > 0) {
  //   children.push(
  //     ui.text("Request trend"),
  //     ui.chart({
  //       mt: SIZE.xl,
  //       kind: "line",
  //       labels: series.map((point) => chartLabel(app, point, hourly)),
  //       series: [{ name: t("usage.chart"), values: series.map((point) => point.requests) }],
  //       w: "full",
  //       label: t("usage.chart"),
  //       height: 72,
  //     }),
  //   );
  // } else {
  //   children.push(
  //     ui.row(
  //       {
  //         align: "center",
  //         justify: "center",
  //         gap: SIZE.sm,
  //         pad: SIZE.lg,
  //         h: 96,
  //         border: "border-weak",
  //         radius: SIZE.default,
  //       },
  //       [
  //         ui.icon("warning", { size: TEXTSIZE.lg, color: "text-weaker" }),
  //         ui.text(t("usage.noData"), { size: TEXTSIZE.default, color: "text-weaker" }),
  //       ],
  //     ),
  //   );
  // }

  // Quota sections
  if (plan?.windows.week || plan?.windows.month) {
    children.push(
      ui.col({ gap: SIZE.default }, [
        ui.row(
          {
            gap: SIZE.default,
            w: "full",
            justify: "between",
            align: "center",
          },
          [
            ui.text("Quota", {
              size: TEXTSIZE.xl,
              weight: "semibold",
            }),
          ],
        ),
        ...(plan.windows.week ? [quotaSection(app, QUOTA_LABELS.week, plan.windows.week)] : []),
        ...(plan.windows.month ? [quotaSection(app, QUOTA_LABELS.month, plan.windows.month)] : []),
      ]),
    );
  }

  // Partial-failure note
  if (snapshot.errors.length > 0) {
    children.push(
      ui.row(
        { align: "center", gap: SIZE.sm, wrap: true, w: "full" },
        snapshot.errors.map((error) =>
          ui.badge({
            text: error,
            icon: "warning",
            variant: "warning",
          }),
        ),
      ),
    );
  }

  return ui.col(
    {
      minW: 360,
      maxW: 400,
      w: "full",
      maxH: 640,
      scrollY: true,
      px: SIZE["2xs"],
      fill: "surface-1",
      radius: SIZE.lg,
      border: "border-weak",
      raise: true,
      shadow: "raised",
      clip: true,
    },
    [
      ui.row(
        {
          align: "center",
          gap: SIZE.default,
          w: "full",
          justify: "between",
          pad: SIZE.default,
        },
        [
          Header(app),
          ui.select({
            key: `ockq:popover-range`,
            value: range,
            options: RANGES.map((value) => ({ value, label: t(RANGE_KEYS[value]) })),
            label: t("popover.range"),
            help: t("popover.range"),
            onChange: view.Handler((event) => {
              if (!isUsageRange(event.value)) return;
              app.uiState.popoverRange = event.value;
              app.fireUi();
            }),
          }),
        ],
      ),
      ui.divider(),
      ui.col({ gap: SIZE.xl, w: "full", pad: SIZE.default, fill: "bg-base" }, children),
    ],
  );
}
