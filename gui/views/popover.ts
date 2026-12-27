import ui from "@opencode/ui";
import {
  controlBox,
  Header,
  hasKenariData,
  quotaFillFraction,
  quotaFillPct,
  readOption,
  resetNode,
  SIZE,
  TEXTSIZE,
} from "../components/components";
import { formatElapsed, formatTokens } from "../components/format";
import type { MessageKey } from "../components/i18n";
import { type AppContext, updatedLabel } from "../components/state";
import type { PaceStatus, UsageRange, WeeklyResetStatus, WindowPayload } from "../components/types";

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
const DAY_MS = 1_000 * 60 * 60 * 24;
const PACE_TONE: Record<PaceStatus, "neutral" | "warning" | "danger" | "success"> = {
  "on-track": "success",
  tight: "warning",
  "will-exceed": "danger",
  "limit-reached": "danger",
  "insufficient-data": "neutral",
  "window-ended": "neutral",
};

function expireColor(endsMs: number): Color {
  if (endsMs < 3 * DAY_MS) {
    return "status-danger";
  }
  if (endsMs < 7 * DAY_MS) {
    return "status-warning";
  }
  return "status-success";
}

function stat(label: string, value: string): UiNode {
  return ui.col(
    {
      gap: SIZE.xs,
      grow: 1,
      pad: SIZE.default,
      fill: "surface-hover",
      radius: SIZE.default,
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

const WEEKLY_RESET_REASON_KEYS: Record<string, MessageKey> = {
  used: "quota.weeklyReset.used",
  week_unused: "quota.weeklyReset.weekUnused",
  month_exhausted: "quota.weeklyReset.monthExhausted",
  not_eligible: "quota.weeklyReset.notEligible",
};

function weeklyResetLabel(app: AppContext, weeklyReset: WeeklyResetStatus): string {
  if (weeklyReset.available) {
    return app.t("quota.weeklyReset.available", { amount: app.money(weeklyReset.refillRp) });
  }
  const key =
    weeklyReset.reason !== undefined ? WEEKLY_RESET_REASON_KEYS[weeklyReset.reason] : undefined;
  return app.t(key ?? "quota.weeklyReset.notEligible");
}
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
    const tone = PACE_TONE[pace.status];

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
      shadow: "raised",
      clip: true,
    },
    [
      ui.row({ gap: SIZE.default, w: "full", pad: SIZE.default }, [Header(app)]),
      ui.divider(),
      ui.col({ gap: SIZE.default, w: "full", pad: SIZE.default }, [
        stateColumn([
          ui.loader(),
          ui.text(app.t("loading"), { size: TEXTSIZE.default, color: "text-weak" }),
        ]),
      ]),
    ],
  );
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
          key: "ocku:popover-settings",
          text: app.t("error.openSettings"),
          icon: "settings-gear",
          variant: "neutral",
          size: "small",
          mt: SIZE.sm,
          w: "full",
          onPress: () => app.layout.OpenSettings("ocku:settings"),
        })
      : ui.button({
          key: "ocku:popover-retry",
          text: app.t("error.retry"),
          icon: "outline-rotate-clockwise",
          variant: "neutral",
          size: "small",
          mt: SIZE.sm,
          w: "full",
          onPress: () => app.refresh(),
        }),
  );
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
      shadow: "raised",
      clip: true,
    },
    [
      ui.row({ gap: SIZE.default, w: "full", pad: SIZE.default }, [Header(app)]),
      ui.divider(),
      ui.col({ gap: SIZE.default, w: "full", pad: SIZE.default }, [stateColumn(children)]),
    ],
  );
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
  const usageMeta = snapshot.usageMeta?.[range];
  const usageFreshness = updatedLabel(app, usageMeta?.syncedAt);
  const plan = snapshot.plan;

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
    const color = expireColor(endsMs);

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
                  color,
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
          ui.text(t("popover.usageTitle"), {
            size: TEXTSIZE.xl,
            weight: "semibold",
          }),
          ui.button({
            key: "ocku:popover-detailed",
            text: app.t("usage.detailed"),
            size: "small",
            onPress: () => {
              app.layout.OpenPanel("ocku:panel");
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
        stat(
          t(usageMeta?.estimated ? "stats.priceEstimated" : "stats.price"),
          app.money(usage?.costRp ?? 0),
        ),
        stat(
          t("stats.saved"),
          app.money(Math.max(0, (usage?.catalogRp ?? 0) - (usage?.costRp ?? 0))),
        ),
      ]),
      ...(usageFreshness
        ? [
            ui.text(
              t(usageMeta?.estimated ? "panel.usage.estimatedNote" : "panel.usage.syncedNote", {
                when: usageFreshness,
              }),
              { size: TEXTSIZE.sm, color: "text-weaker" },
            ),
          ]
        : []),
    ]),
  );

  // Quota sections
  if (plan?.windows.week || plan?.windows.month) {
    const quotaAt = snapshot.quotaFetchedAt > 0 ? snapshot.quotaFetchedAt : snapshot.fetchedAt;
    const quotaFreshness = updatedLabel(app, quotaAt);
    const quotaStale =
      quotaAt > 0 && app.now() - quotaAt > 2 * snapshot.settings.refreshSeconds * 1000;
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
            ui.col({ gap: SIZE["2xs"] }, [
              ui.text(t("popover.quotaTitle"), {
                size: TEXTSIZE.xl,
                weight: "semibold",
              }),
              ...(quotaFreshness
                ? [
                    ui.text(
                      quotaStale
                        ? app.t("pace.withStale", { text: quotaFreshness, stale: t("pace.stale") })
                        : quotaFreshness,
                      {
                        size: TEXTSIZE.sm,
                        color: quotaStale ? "status-warning" : "text-weaker",
                      },
                    ),
                  ]
                : []),
            ]),
            ...(snapshot.plan?.weeklyReset
              ? [
                  ui.tooltip({}, [
                    ui.button({
                      key: "ocku:popover-weekly-reset",
                      icon: "refresh",
                      text: app.t("quota.weeklyReset"),
                      disabled: !snapshot.plan.weeklyReset.available,
                      size: "small",
                      onPress: () => {
                        app.system.OpenExternal("https://kenari.id/plan");
                      },
                    }),
                    ui.text(weeklyResetLabel(app, snapshot.plan.weeklyReset)),
                  ]),
                ]
              : []),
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
          ui.tooltip({}, [
            controlBox([
              ui.select({
                key: "ocku:popover-range",
                value: range,
                options: RANGES.map((value) => ({ value, label: t(RANGE_KEYS[value]) })),
                label: t("popover.range"),
                onChange: view.Handler((event) => {
                  const next = readOption(event.value, RANGES);
                  if (!next) {
                    return;
                  }
                  app.uiState.popoverRange = next;
                  app.fireUi();
                }),
              }),
            ]),
            ui.text(t("popover.range")),
          ]),
        ],
      ),
      ui.divider(),
      ui.col({ gap: SIZE.xl, w: "full", pad: SIZE.default, fill: "bg-base" }, children),
    ],
  );
}
