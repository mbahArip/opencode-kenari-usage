import { usePlugin } from "@opencode/plugin/gui";
import { createMemo, createSignal, For, Show } from "solid-js";
import {
  colorForProvider,
  formatTokens,
  providerDisplayName,
  sharePercent,
  sliceTotals,
  splitModelKey,
} from "../../../lib/view.js";
import type { Snapshot, UsageSlice } from "../../../types/index.js";
import { ModelRow } from "../../components/modelRow.jsx";
import type { definition } from "../../definition.js";

type Range = "today" | "7d" | "30d";
const RANGES = ["today", "7d", "30d"] as const satisfies ReadonlyArray<Range>;

function sliceForRange(snapshot: Snapshot, range: Range): UsageSlice {
  if (range === "today") return snapshot.usage.today;
  if (range === "7d") return snapshot.usage.last7d;
  return snapshot.usage.last30d;
}

function ProviderBar(props: {
  readonly parts: ReadonlyArray<{ model: string; tokens: number }>;
  readonly colors: Record<string, string>;
  readonly names: Record<string, string>;
}) {
  const breakdown = createMemo(() => {
    const seen = new Map<string, number>();
    for (const { model, tokens } of props.parts) {
      const { provider } = splitModelKey(model);
      seen.set(provider, (seen.get(provider) ?? 0) + tokens);
    }
    const entries = [...seen.entries()];
    const total = entries.reduce((sum, [, t]) => sum + t, 0);
    return { entries, total };
  });
  return (
    <div class="ockq:flex ockq:h-2 ockq:overflow-hidden ockq:rounded ockq:bg-[#333]">
      <For each={breakdown().entries}>
        {([provider, tokens]) => (
          <div
            title={`${providerDisplayName(provider, props.names)}: ${formatTokens(tokens)}`}
            style={{
              width: `${breakdown().total > 0 ? (tokens / breakdown().total) * 100 : 0}%`,
              background: colorForProvider(provider, props.colors),
            }}
          />
        )}
      </For>
    </div>
  );
}

function UsageBlock(props: {
  readonly slice: UsageSlice;
  readonly colors: Record<string, string>;
  readonly names: Record<string, string>;
  readonly label: string;
}) {
  const ctx = usePlugin<typeof definition>();
  const [expanded, setExpanded] = createSignal(false);
  const parts = () =>
    Object.entries(props.slice.byModel)
      .map(([model, entry]) => ({ model, ...entry }))
      .sort((a, b) => b.tokens - a.tokens);
  const top = () => (expanded() ? parts() : parts().slice(0, 8));
  const rest = () => parts().length - top().length;
  const totals = () => sliceTotals(props.slice);
  return (
    <div class="ockq:flex ockq:flex-col ockq:gap-1.5">
      <div class="ockq:flex ockq:justify-between">
        <span>{props.label}</span>
        <span>
          ${props.slice.cost.toFixed(2)} · {formatTokens(props.slice.tokens)}
        </span>
      </div>
      <ProviderBar parts={parts()} colors={props.colors} names={props.names} />
      <div class="ockq:text-xs ockq:opacity-85">
        {formatTokens(totals().input)} input · {formatTokens(totals().output)} output ·{" "}
        {formatTokens(totals().cache)} cache · ${totals().cost.toFixed(2)}
      </div>
      <div class="ockq:mt-1 ockq:flex ockq:flex-col ockq:gap-2">
        <For each={top()}>
          {(part) => {
            const { provider } = splitModelKey(part.model);
            return (
              <ModelRow
                entry={part}
                share={sharePercent(part.tokens, props.slice.tokens)}
                providerLabel={providerDisplayName(provider, props.names)}
                nameColor={colorForProvider(provider, props.colors)}
              />
            );
          }}
        </For>
        <Show when={!expanded() && rest() > 0}>
          <ctx.ui.Button variant="neutral" size="large" onClick={() => setExpanded(true)}>
            Show +{rest()} {ctx.t("kenari.moreModels")}
          </ctx.ui.Button>
        </Show>
        <Show when={expanded()}>
          <ctx.ui.Button variant="neutral" size="large" onClick={() => setExpanded(false)}>
            {ctx.t("kenari.showLess")}
          </ctx.ui.Button>
        </Show>
      </div>
    </div>
  );
}

export function PanelView(props: {
  readonly snapshot: Snapshot | undefined;
  readonly error: string | undefined;
}) {
  const ctx = usePlugin<typeof definition>();
  const [range, setRange] = createSignal<Range>("30d");
  return (
    <div class="ockq:flex ockq:flex-col ockq:gap-4 ockq:p-3">
      <div class="ockq:flex ockq:items-center ockq:justify-between">
        <span class="ockq:font-bold">{ctx.t("kenari.combined")}</span>
        <ctx.ui.Select
          label={ctx.t("kenari.range")}
          value={range()}
          onChange={(value) => setRange(value as Range)}
          options={RANGES.map((value) => ({ value, label: ctx.t(`kenari.range.${value}`) }))}
        />
      </div>
      <Show when={props.error}>
        {(message) => <div class="ockq:text-red-500">{message()}</div>}
      </Show>
      <Show
        when={props.snapshot}
        fallback={
          <div class="ockq:flex ockq:min-h-[10dvh] ockq:w-full ockq:place-items-center ockq:justify-center ockq:gap-2">
            <ctx.ui.Loader />
            {ctx.t("kenari.loading")}
          </div>
        }
      >
        {(snapshot) => (
          <UsageBlock
            slice={sliceForRange(snapshot(), range())}
            colors={snapshot().colors}
            names={snapshot().providerNames}
            label={ctx.t("kenari.combinedUsage")}
          />
        )}
      </Show>
    </div>
  );
}
