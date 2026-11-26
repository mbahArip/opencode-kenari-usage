import { usePlugin } from "@opencode/plugin/gui";
import { createMemo, createSignal, For, Show } from "solid-js";
import { colorForModel, resetRelative, sharePercent, updatedAgo } from "../../../lib/view.js";
import type { KenariView, QuotaPoint, Snapshot, UsageSlice } from "../../../types/index.js";
import { ModelRow } from "../../components/modelRow.jsx";
import { QuotaBar } from "../../components/quotaBar.jsx";
import { Separator } from "../../components/separator.jsx";
import type { definition } from "../../definition.js";

type Range = "today" | "7d" | "30d";
const RANGES = ["today", "7d", "30d"] as const satisfies ReadonlyArray<Range>;

function groupedQuotas(
  kenari: KenariView,
): Array<{ key: string; quotas: ReadonlyArray<QuotaPoint> }> {
  const groups = new Map<string, Array<QuotaPoint>>();
  for (const quota of kenari.quotas) {
    const list = groups.get(quota.key) ?? [];
    list.push(quota);
    groups.set(quota.key, list);
  }
  return [...groups.entries()].map(([key, quotas]) => ({ key, quotas }));
}

function sliceForRange(snapshot: Snapshot, range: Range): UsageSlice {
  if (range === "today") return snapshot.usage.today;
  if (range === "7d") return snapshot.usage.last7d;
  return snapshot.usage.last30d;
}

function PlanHero(props: { readonly kenari: KenariView }) {
  const ctx = usePlugin<typeof definition>();
  const locale = () => ctx.locale.locale();
  return (
    <Show when={props.kenari.plan}>
      {(plan) => (
        <>
          <div class="ockq:flex ockq:flex-col ockq:gap-0.5">
            <div class="ockq:text-xl ockq:font-bold">{plan().name ?? plan().title}</div>
            <Show when={plan().endsAt}>
              {(endsAt) => (
                <div class="ockq:text-xs ockq:opacity-70">
                  {ctx.t("kenari.ends")} {resetRelative(endsAt(), Date.now(), locale()) ?? endsAt()}
                </div>
              )}
            </Show>
            <For each={plan().stats}>
              {(stat) => (
                <div class="ockq:flex ockq:justify-between ockq:text-xs">
                  <span>{stat.label}</span>
                  <span>
                    {stat.display}
                    <Show when={stat.resetAt}>
                      {(resetAt) => (
                        <span class="ockq:opacity-70">
                          {" "}
                          · {resetRelative(resetAt(), Date.now(), locale()) ?? ""}
                        </span>
                      )}
                    </Show>
                  </span>
                </div>
              )}
            </For>
          </div>
          <Separator />
        </>
      )}
    </Show>
  );
}

function KenariDetail(props: { readonly kenari: KenariView; readonly snapshot: Snapshot }) {
  const ctx = usePlugin<typeof definition>();
  const [range, setRange] = createSignal<Range>(props.kenari.usageRange);
  const slice = () => sliceForRange(props.snapshot, range());
  const locale = () => ctx.locale.locale();
  const rows = createMemo(() =>
    Object.entries(slice().byModel)
      .filter(([model]) => model.toLowerCase().startsWith("kenari/"))
      .map(([model, entry]) => ({ model, ...entry }))
      .sort((a, b) => b.tokens - a.tokens),
  );
  return (
    <div class="ockq:flex ockq:flex-col ockq:gap-3">
      <PlanHero kenari={props.kenari} />
      <div class="ockq:flex ockq:w-full ockq:flex-col ockq:gap-3">
        <For each={groupedQuotas(props.kenari)}>
          {(group) => {
            const worst = group.quotas.reduce((a, b) =>
              (b.percent ?? 0) > (a.percent ?? 0) ? b : a,
            );
            const accounts = group.quotas
              .filter((q) => q.account)
              .map((q) => ({ name: q.account ?? "", percent: q.percent }));
            const reset = resetRelative(worst.resetAt, Date.now(), locale());
            return (
              <QuotaBar
                label={group.key}
                percent={worst.percent}
                detail={reset ? `resets ${reset}` : worst.display}
                accounts={accounts}
              />
            );
          }}
        </For>
      </div>
      <Separator />
      <div class="ockq:flex ockq:items-center ockq:justify-between">
        <div class="ockq:font-semibold">{ctx.t("kenari.usage")}</div>
        <ctx.ui.Select
          label={ctx.t("kenari.range")}
          value={range()}
          onChange={(value) => setRange(value as Range)}
          options={RANGES.map((value) => ({ value, label: ctx.t(`kenari.range.${value}`) }))}
        />
      </div>
      <div class="ockq:flex ockq:flex-col ockq:gap-1.5">
        <For each={rows()}>
          {(row) => (
            <ModelRow
              entry={row}
              share={sharePercent(row.tokens, slice().tokens)}
              providerLabel={undefined}
              nameColor={colorForModel(row.model, props.snapshot.modelColors)}
            />
          )}
        </For>
      </div>
    </div>
  );
}

export function PopoverView(props: {
  readonly snapshot: Snapshot | undefined;
  readonly onRefresh: () => void;
  readonly onOpenPanel: () => void;
}) {
  const ctx = usePlugin<typeof definition>();
  return (
    <div class="ockq:flex ockq:min-w-80 ockq:flex-col ockq:gap-3 ockq:p-3">
      <div class="ockq:flex ockq:items-center ockq:justify-end">
        <ctx.ui.IconButton
          icon="outline-rotate-clockwise"
          label={ctx.t("pill.refresh")}
          onClick={() => props.onRefresh()}
        />
      </div>
      <Show when={props.snapshot} fallback={<div>{ctx.t("kenari.loading")}</div>}>
        {(snapshot) => <KenariDetail kenari={snapshot().kenari} snapshot={snapshot()} />}
      </Show>
      <Show when={props.snapshot}>
        {(snapshot) => (
          <>
            <Separator />
            <div class="ockq:flex ockq:justify-between ockq:text-[11px] ockq:opacity-70">
              <span>{updatedAgo(snapshot().fetchedAt)}</span>
              <Show
                when={snapshot().kenari.error}
                fallback={
                  <ctx.ui.Button
                    variant="ghost-muted"
                    size="small"
                    onClick={() => props.onOpenPanel()}
                  >
                    {ctx.t("kenari.combinedHint")}
                  </ctx.ui.Button>
                }
              >
                {(message) => <span>{message()}</span>}
              </Show>
            </div>
          </>
        )}
      </Show>
    </div>
  );
}
