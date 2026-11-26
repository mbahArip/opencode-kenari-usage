import { usePlugin } from "@opencode/plugin/gui";
import type { LucideIcon } from "lucide-solid";
import ArrowDownToLine from "lucide-solid/icons/arrow-down-to-line";
import ArrowUp from "lucide-solid/icons/arrow-up";
import RotateCw from "lucide-solid/icons/rotate-cw";
import { formatTokens, splitModelKey } from "../../lib/view.js";
import type { definition } from "../definition.js";

export interface ModelRowEntry {
  readonly model: string;
  readonly cost: number;
  readonly tokens: number;
  readonly input: number;
  readonly output: number;
  readonly cache: number;
}

function TokenStat(props: {
  readonly icon: LucideIcon;
  readonly tooltip: string;
  readonly tokens: number;
}) {
  const ctx = usePlugin<typeof definition>();
  const Icon = props.icon;
  return (
    <ctx.ui.Tooltip value={props.tooltip}>
      <span class="ockq:inline-flex ockq:items-center ockq:gap-0.5">
        <Icon size={14} />
        {formatTokens(props.tokens)}
      </span>
    </ctx.ui.Tooltip>
  );
}

export function ModelRow(props: {
  readonly entry: ModelRowEntry;
  readonly share: number;
  readonly providerLabel: string | undefined;
  readonly nameColor: string | undefined;
}) {
  const { name } = splitModelKey(props.entry.model);
  return (
    <div class="ockq:flex ockq:flex-col ockq:gap-0.5 ockq:border-b ockq:border-current/12 ockq:pb-2 ockq:leading-[1.3]">
      <div class="ockq:grid ockq:grid-cols-[1fr_auto] ockq:gap-2 ockq:text-xs">
        <span class="ockq:truncate">{name}</span>
        <span class="ockq:whitespace-nowrap">
          ${props.entry.cost.toFixed(2)} · {props.share.toFixed(0)}%
        </span>
      </div>
      <div class="ockq:grid ockq:grid-cols-2 ockq:place-items-start ockq:gap-1">
        {props.providerLabel ? (
          <span
            class="ockq:rounded-full ockq:px-1.5 ockq:py-0.5 ockq:text-[11px] ockq:font-semibold"
            style={{
              background: `color-mix(in oklch, ${props.nameColor ?? "white"} 20%, transparent)`,
              color: props.nameColor,
            }}
          >
            {props.providerLabel}
          </span>
        ) : (
          <span />
        )}
        <div class="ockq:flex ockq:w-full ockq:items-center ockq:justify-end ockq:gap-2 ockq:text-right ockq:text-[11px] ockq:opacity-70">
          <TokenStat icon={ArrowUp} tooltip="Input tokens" tokens={props.entry.input} />
          <TokenStat icon={ArrowDownToLine} tooltip="Output tokens" tokens={props.entry.output} />
          <TokenStat icon={RotateCw} tooltip="Cached tokens" tokens={props.entry.cache} />
        </div>
      </div>
    </div>
  );
}
