import { usePlugin } from "@opencode/plugin/gui";
import { defineChart } from "@tanstack/charts";
import { barY } from "@tanstack/charts/bar";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { Chart } from "@tanstack/charts/solid";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import BarChart from "lucide-solid/icons/chart-column";
import ExternalLink from "lucide-solid/icons/external-link";
import { createMemo, createSignal, Show } from "solid-js";
import type { PaceDetail, PaceStatus } from "../../../lib/view.js";
import {
  baselineFromSeries,
  formatResetDuration,
  formatRupiah,
  formatTokens,
  kenariFailed,
  PROJECTED_DISPLAY_CAP_PCT,
  paceDetail,
  quotaColor,
} from "../../../lib/view.js";
import type {
  QuotaWindow,
  Snapshot,
  UsageBlock,
  UsagePoint,
  UsageRange,
} from "../../../types/index.js";
import { Separator } from "../../components/separator.jsx";
import type { definition } from "../../definition.js";

const RANGES = ["today", "24h", "7d", "30d"] as const satisfies ReadonlyArray<UsageRange>;
const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
// The API returns rolling windows anchored at a plan start (week + 14d, month +
// 30d in the live snapshot), not calendar months, so the month length is exact.
const MONTH_MS = 30 * DAY_MS;

const PACE_COLORS: Record<PaceStatus, string> = {
  "on-track": "#34d399",
  tight: "#facc15",
  "will-exceed": "#f87171",
  "limit-reached": "#f87171",
  "insufficient-data": "#9ca3af",
  "window-ended": "#9ca3af",
};

// "150–200+" when only the high end passes the cap, "200+" when both do.
const formatPctRange = (low: number, high: number) => {
  const cap = PROJECTED_DISPLAY_CAP_PCT;
  if (low >= cap) return `${cap}+`;
  if (high > cap) return `${low}–${cap}+`;
  return low === high ? String(low) : `${low}–${high}`;
};

function QuotaSection(props: {
  readonly label: string;
  readonly window: QuotaWindow;
  readonly periodMs: number;
  readonly now: () => number;
  readonly observedAt: () => number | undefined;
  readonly staleAfterMs: number;
  readonly recent: () => ReadonlyArray<UsagePoint> | undefined;
  readonly recentBucketMs: number;
  readonly recentLookback: number;
  /** Daily buckets the baseline rate is measured over; the newest partial day is dropped. */
  readonly baselinePoints: () => ReadonlyArray<UsagePoint> | undefined;
  readonly baselineBucketMs: number;
  readonly profile?: () => ReadonlyArray<UsagePoint> | undefined;
}) {
  const ctx = usePlugin<typeof definition>();
  const usedPct = () => Math.round(props.window.usedFrac * 100);
  const reset = () => formatResetDuration(props.window.resetsAt, props.now());

  const pace = createMemo(() => {
    const observedAt = props.observedAt() ?? props.now();
    const points = props.recent();
    const baselinePoints = props.baselinePoints();
    return paceDetail(props.window, props.periodMs, {
      now: props.now(),
      observedAt,
      staleAfterMs: props.staleAfterMs,
      recent: points
        ? { points, bucketMs: props.recentBucketMs, lookback: props.recentLookback }
        : undefined,
      // Count and span come from the same complete buckets, so the baseline
      // rate covers exactly the span it was measured over.
      baseline: baselinePoints
        ? baselineFromSeries(baselinePoints, props.baselineBucketMs, observedAt)
        : undefined,
      profile: props.profile?.(),
    });
  });

  const willExceedText = (detail: PaceDetail, pct: string) => {
    const range = detail.runOutRange;
    if (range) {
      const { earliestBeforeReset: earliest, latestBeforeReset: latest } = range;
      // No latest bound: the slowest rate stays under budget.
      if (latest === undefined) return ctx.t("kenari.paceWillExceedMaybe", { pct, earliest });
      // Later bound first, since it has the smaller gap before reset.
      if (latest !== earliest)
        return ctx.t("kenari.paceWillExceedRange", { pct, latest, earliest });
    }
    return detail.runOutBeforeReset
      ? ctx.t("kenari.paceWillExceed", { pct, when: detail.runOutBeforeReset })
      : ctx.t("kenari.paceWillExceedUnknown", { pct });
  };

  const baseText = (detail: PaceDetail): string => {
    switch (detail.status) {
      case "insufficient-data":
        return ctx.t("kenari.paceInsufficient");
      case "window-ended":
        return ctx.t("kenari.paceWindowEnded");
      case "limit-reached":
        return ctx.t("kenari.paceLimitReached", {
          when: detail.resetsIn ?? ctx.t("kenari.paceNow"),
        });
      default: {
        const fallback = detail.projectedPct ?? detail.usedPct;
        const pct = formatPctRange(
          detail.projectedRange?.lowPct ?? fallback,
          detail.projectedRange?.highPct ?? fallback,
        );
        if (detail.status === "on-track") return ctx.t("kenari.paceOnTrack", { pct });
        if (detail.status === "tight") return ctx.t("kenari.paceTight", { pct });
        return willExceedText(detail, pct);
      }
    }
  };

  // Stale data matters for every state except window-ended, including
  // limit-reached, where the window may have reset since the last fetch.
  const statusText = (detail: PaceDetail) => {
    const text = baseText(detail);
    return detail.stale && detail.status !== "window-ended"
      ? ctx.t("kenari.paceWithStale", { text, stale: ctx.t("kenari.paceStale") })
      : text;
  };

  // Only worth showing when the user needs to change something.
  const dailyText = (detail: PaceDetail) => {
    if (detail.status !== "tight" && detail.status !== "will-exceed") return undefined;
    if (detail.safeDailyPct === undefined || detail.currentDailyPct === undefined) return undefined;
    return ctx.t("kenari.paceDaily", {
      safe: String(detail.safeDailyPct),
      current: String(detail.currentDailyPct),
    });
  };

  return (
    <div class="ockq:grid ockq:gap-1.5">
      <div class="ockq:flex ockq:items-end ockq:justify-between ockq:gap-3">
        <h3 class="ockq:font-semibold ockq:text-base">{props.label}</h3>
        <span class="ockq:text-sm">
          {usedPct()}% {ctx.t("kenari.used")}
        </span>
      </div>

      <div class="ockq:grid ockq:gap-1">
        <div class="ockq:relative ockq:h-1.5 ockq:rounded-full ockq:bg-current/15 ockq:flex ockq:items-center">
          <div
            class="ockq:h-3 ockq:rounded-full ockq:absolute ockq:w-1 ockq:bg-current ockq:-translate-x-1/2 ockq:z-10"
            style={{
              left: `${usedPct()}%`,
            }}
          />
          <div
            class="ockq:h-full ockq:rounded-l-full ockq:rounded-r-sm"
            style={{
              width: `${usedPct()}%`,
              background: quotaColor(props.window.usedFrac),
            }}
          />
          <Show when={pace()}>
            {(detail) => (
              <>
                <div
                  class="ockq:h-full ockq:rounded-l-full ockq:rounded-r-sm ockq:absolute ockq:opacity-25"
                  style={{
                    width: `${detail().elapsedPct}%`,
                    background: quotaColor(props.window.usedFrac),
                  }}
                />
                <div
                  class="ockq:h-2.5 ockq:rounded-full ockq:absolute ockq:w-0.5 ockq:bg-current ockq:-translate-x-1/2 ockq:opacity-25"
                  style={{
                    left: `${detail().elapsedPct}%`,
                  }}
                />
              </>
            )}
          </Show>
        </div>
        <div class="ockq:flex ockq:items-start ockq:justify-between ockq:w-full">
          {Array.from({ length: 5 }, () => (
            <div class="ockq:size-1 ockq:rounded-full ockq:bg-current/25 ockq:odd:bg-current/50 ockq:odd:size-1.5" />
          ))}
        </div>
      </div>

      <div class="ockq:flex ockq:justify-between ockq:gap-3 ockq:opacity-66 ockq:text-[11px] ockq:-mt-1">
        <span>
          {formatRupiah(props.window.remainingRp)} {ctx.t("kenari.left")}
        </span>
        <Show when={reset()} fallback={<span>{ctx.t("kenari.resetsNow")}</span>}>
          {(value) => (
            <span>
              {value() === "now"
                ? ctx.t("kenari.resetsNow")
                : `${ctx.t("kenari.resetsIn")} ${value()}`}
            </span>
          )}
        </Show>
      </div>
      <Show when={pace()}>
        {(detail) => (
          <div class="ockq:flex ockq:flex-col ockq:gap-0.5 ockq:text-xs ockq:-mt-2 ockq:text-start ockq:text-pretty">
            <span style={{ color: PACE_COLORS[detail().status] }}>{statusText(detail())}</span>
            <Show when={dailyText(detail())}>
              {(text) => (
                <span class="ockq:opacity-80" style={{ color: PACE_COLORS[detail().status] }}>
                  {text()}
                </span>
              )}
            </Show>
          </div>
        )}
      </Show>
    </div>
  );
}

function KenariDetail(props: {
  readonly snapshot: () => Snapshot | undefined;
  readonly now: () => number;
  readonly onOpenPanel: () => void;
}) {
  const ctx = usePlugin<typeof definition>();
  const [range, setRange] = createSignal<UsageRange>("24h");
  const kenari = () => props.snapshot()?.kenari;
  const plan = () => kenari()?.plan;
  const usage = (): UsageBlock | undefined => kenari()?.usage?.[range()];
  const series = (): ReadonlyArray<UsagePoint> | undefined => kenari()?.series?.[range()];
  const hourly = () => range() === "today" || range() === "24h";

  return (
    <div class="ockq:flex ockq:flex-col ockq:gap-1.5 ockq:[&>section]:px-3 ockq:[&>section]:py-1.5">
      {/* Head */}
      <section class="ockq:flex ockq:items-center ockq:gap-3 ockq:justify-between ockq:-mb-3">
        <div class="ockq:flex ockq:items-center ockq:justify-start ockq:gap-1.5">
          <ctx.ui.Icon name={ctx.icons.kenari} />
          <h2 class="ockq:font-semibold">{ctx.t("kenari.title")}</h2>
        </div>

        <ctx.ui.Tooltip value={ctx.t("kenari.pickRange")}>
          <ctx.ui.Select
            label={ctx.t("kenari.range")}
            value={range()}
            onChange={(value) => setRange(value)}
            options={RANGES.map((value) => ({
              value,
              label: ctx.t(`kenari.range.${value}`),
            }))}
          />
        </ctx.ui.Tooltip>
      </section>

      {/* Plan */}
      <Show
        when={plan()?.name}
        fallback={
          <section class="ockq:flex ockq:flex-col ockq:gap-1.5 ockq:px-0!">
            <div class="ockq:grid ockq:px-3 ">
              <h2 class="ockq:text-lg ockq:font-semibold ockq:leading-relaxed">
                {ctx.t("kenari.noPlan")}
              </h2>
            </div>
          </section>
        }
      >
        <section class="ockq:flex ockq:flex-col ockq:gap-1.5 ockq:px-0!">
          <div class="ockq:grid ockq:px-3">
            <h2 class="ockq:text-lg ockq:font-semibold ockq:leading-relaxed">{plan()?.name}</h2>
            <Show when={plan()?.endsAt}>
              {(endsAt) => (
                <span class="ockq:opacity-66 ockq:text-xs">
                  {ctx.t("kenari.plan.expiresIn", {
                    when: formatResetDuration(endsAt(), props.now()) ?? endsAt(),
                  })}
                </span>
              )}
            </Show>
          </div>

          <div class="grid ockq:border-y ockq:border-black/10 ockq:dark:border-white/10 ockq:mt-1">
            <div class="ockq:grid ockq:grid-cols-3 ockq:[&>div]:border-r ockq:[&>div]:last-of-type:border-r-0 ockq:[&>div]:border-black/10 ockq:[&>div]:dark:border-white/10">
              <div class="ockq:flex ockq:flex-col ockq:items-start ockq:justify-center ockq:w-full ockq:p-3">
                <span class="ockq:opacity-66 ockq:text-xs">{ctx.t("kenari.plan.requests")}</span>
                <h3 class="ockq:font-medium ockq:text-base">{usage()?.requests ?? 0}</h3>
              </div>

              <div class="ockq:flex ockq:flex-col ockq:items-start ockq:justify-center ockq:w-full ockq:p-3">
                <span class="ockq:opacity-66 ockq:text-xs">{ctx.t("kenari.plan.tokens")}</span>
                <h3 class="ockq:font-medium ockq:text-base">
                  {formatTokens(usage()?.tokens ?? 0)}
                </h3>
              </div>

              <div class="ockq:flex ockq:flex-col ockq:items-start ockq:justify-center ockq:w-full ockq:p-3">
                <span class="ockq:opacity-66 ockq:text-xs">{ctx.t("kenari.plan.cacheHit")}</span>
                <h3 class="ockq:font-medium ockq:text-base">
                  {usage()?.cached && (usage()?.input ?? 0) > 0
                    ? `${Math.round(((usage()?.cached ?? 0) / (usage()?.input ?? 0)) * 100)}%`
                    : 0}
                </h3>
              </div>
            </div>

            <Separator />

            <div class="ockq:grid ockq:grid-cols-2 ockq:[&>div]:border-r ockq:[&>div]:last-of-type:border-r-0 ockq:[&>div]:border-black/10 ockq:[&>div]:dark:border-white/10">
              <div class="ockq:flex ockq:flex-col ockq:items-start ockq:justify-center ockq:w-full ockq:p-3">
                <span class="ockq:opacity-66 ockq:text-xs">{ctx.t("kenari.plan.price")}</span>
                <h3 class="ockq:font-medium ockq:text-base">
                  {formatRupiah(usage()?.costRp ?? 0)}
                </h3>
              </div>

              <div class="ockq:flex ockq:flex-col ockq:items-start ockq:justify-center ockq:w-full ockq:p-3">
                <span class="ockq:opacity-66 ockq:text-xs">{ctx.t("kenari.plan.saved")}</span>
                <h3 class="ockq:font-medium ockq:text-base">
                  {formatRupiah((usage()?.catalogRp ?? 0) - (usage()?.costRp ?? 0))}
                </h3>
              </div>
            </div>
          </div>
        </section>
      </Show>

      {/* Usage */}
      <section class="ockq:flex ockq:flex-col ockq:px-0! ockq:gap-1.5 ockq:pb-0!">
        <div class="ockq:flex ockq:items-center ockq:justify-between ockq:gap-3 ockq:px-3">
          <h3 class="ockq:font-semibold ockq:text-base">{ctx.t("kenari.usageChart")}</h3>
          <ctx.ui.Button variant={"neutral"} onClick={() => props.onOpenPanel()}>
            <BarChart class="ockq:size-3" />
            {ctx.t("kenari.seeDetails")}
          </ctx.ui.Button>
        </div>

        <Show
          when={series()}
          fallback={
            <div class="ockq:flex ockq:items-center ockq:justify-center ockq:flex-col ockq:py-6">
              <ctx.ui.Icon name="warning" />
              <span>{ctx.t("kenari.noData")}</span>
            </div>
          }
        >
          {(points) => {
            const chartDefinition = createMemo(() =>
              defineChart({
                marks: [
                  barY(points(), {
                    x: "label",
                    y: "requests",
                    fill: "var(--ockq-chart-bar, #3b82f6)",
                  }),
                ],
                scales: {
                  x: { scale: () => scaleBand<string>().padding(0.3) },
                  y: { scale: scaleLinear },
                },
                guides: false,
                margin: { top: 8 },
                tooltip: {
                  use: tooltip,
                  portal,
                  className: "ockq-chart-tooltip",
                  content: (hovered) => {
                    const point = hovered[0]?.datum;
                    if (!point) return { rows: [] };
                    const title =
                      hourly() && point.at !== undefined
                        ? new Date(point.at).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : point.label;
                    return {
                      title,
                      rows: [
                        {
                          label: ctx.t("kenari.chart.requests"),
                          value: String(point.requests),
                        },
                      ],
                    };
                  },
                },
              }),
            );

            return (
              <div class="ockq-chart-bar ockq:px-3">
                <Chart
                  definition={chartDefinition()}
                  ariaLabel={ctx.t("kenari.usageChart")}
                  height={64}
                  class="ockq:w-full"
                />
              </div>
            );
          }}
        </Show>
      </section>

      <Separator />

      {/* Quota */}
      <Show when={plan()?.windows.week || plan()?.windows.month}>
        <section class="ockq:grid ockq:gap-1.5">
          <Show when={plan()?.windows.week}>
            {(window) => (
              <QuotaSection
                label={ctx.t("kenari.weekly")}
                window={window()}
                periodMs={WEEK_MS}
                now={props.now}
                observedAt={() => props.snapshot()?.fetchedAt}
                staleAfterMs={2 * (props.snapshot()?.refreshSeconds ?? 300) * 1000}
                recent={() => kenari()?.series?.["24h"]}
                recentBucketMs={3_600_000}
                recentLookback={24}
                baselinePoints={() => kenari()?.series?.["7d"]}
                baselineBucketMs={DAY_MS}
                profile={() => kenari()?.series?.["30d"]}
              />
            )}
          </Show>

          <Show when={plan()?.windows.month}>
            {(window) => (
              <QuotaSection
                label={ctx.t("kenari.monthly")}
                window={window()}
                periodMs={MONTH_MS}
                now={props.now}
                observedAt={() => props.snapshot()?.fetchedAt}
                staleAfterMs={2 * (props.snapshot()?.refreshSeconds ?? 300) * 1000}
                recent={() => kenari()?.series?.["7d"]}
                recentBucketMs={DAY_MS}
                recentLookback={7}
                baselinePoints={() => kenari()?.series?.["30d"]}
                baselineBucketMs={DAY_MS}
              />
            )}
          </Show>
        </section>
      </Show>

      {/* Links */}
      <section class="ockq:flex ockq:items-center ockq:gap-1.5 ockq:justify-between ockq:py-0! ockq:px-1.5! ockq:mt-1.5">
        <div class="ockq:grid ockq:grid-cols-2 ockq:gap-1.5 ockq:w-full">
          <ctx.ui.Tooltip value={ctx.t("kenari.pluginRepo")}>
            <ctx.ui.Button
              icon="github"
              onClick={() =>
                ctx.system.openExternal("https://github.com/mbahArip/opencode-kenari-usage")
              }
              size="large"
              class="ockq:w-full"
            >
              {ctx.t("kenari.github")}
              <ExternalLink class="ockq:size-3 ockq:opacity-66" />
            </ctx.ui.Button>
          </ctx.ui.Tooltip>
          <ctx.ui.Tooltip value={ctx.t("kenari.dashboardTooltip")}>
            <ctx.ui.Button
              icon={ctx.icons.kenari}
              onClick={() => ctx.system.openExternal("https://kenari.id/overview")}
              size="large"
              class="ockq:w-full"
            >
              {ctx.t("kenari.dashboard")}
              <ExternalLink class="ockq:size-3 ockq:opacity-66" />
            </ctx.ui.Button>
          </ctx.ui.Tooltip>
        </div>
      </section>
    </div>
  );
}

function NotFound(props: { readonly message: string; readonly onRetry: () => void }) {
  const ctx = usePlugin<typeof definition>();
  return (
    <div class="ockq:flex ockq:flex-col ockq:justify-center ockq:items-center ockq:gap-1.5 ockq:h-fit ockq:px-6 ockq:py-3 ockq:dark:text-red-400 ockq:text-red-600">
      <div class="ockq:flex ockq:justify-center ockq:items-center ockq:flex-col">
        <ctx.ui.Icon name="circle-x" size={"large"} />
        <span class="ockq:font-medium">{ctx.t("kenari.error.title")}</span>
      </div>
      <p class="ockq:text-xs ockq:opacity-60">{props.message ?? ctx.t("kenari.unknownError")}</p>
      <ctx.ui.Button
        variant={"neutral"}
        icon={"outline-rotate-clockwise"}
        onClick={() => props.onRetry()}
      >
        {ctx.t("kenari.error.retry")}
      </ctx.ui.Button>
    </div>
  );
}

export function PopoverView(props: {
  readonly snapshot: () => Snapshot | undefined;
  readonly error: () => string | undefined;
  readonly now: () => number;
  readonly onRefresh: () => void;
  readonly onOpenPanel: () => void;
}) {
  const ctx = usePlugin<typeof definition>();
  return (
    <div class="ockq:flex ockq:flex-col ockq:gap-3 ockq:-ml-1.5 ockq:w-[calc(100%+(--spacing(3)))]">
      <Show
        when={props.snapshot()}
        fallback={
          <Show
            when={props.error()}
            fallback={
              <div class="ockq:flex ockq:flex-col ockq:justify-center ockq:items-center ockq:gap-1.5 ockq:h-fit ockq:px-6 ockq:py-3">
                <ctx.ui.Loader />
                <span class="ockq:animate-pulse">{ctx.t("kenari.loading")}</span>
              </div>
            }
          >
            {(message) => <NotFound message={message()} onRetry={props.onRefresh} />}
          </Show>
        }
      >
        {(snapshot) => (
          <Show
            when={!kenariFailed(snapshot().kenari)}
            fallback={
              <NotFound message={snapshot().kenari.error ?? ""} onRetry={props.onRefresh} />
            }
          >
            <KenariDetail
              snapshot={props.snapshot}
              now={props.now}
              onOpenPanel={props.onOpenPanel}
            />
          </Show>
        )}
      </Show>
    </div>
  );
}
