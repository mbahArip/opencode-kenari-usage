import { For, Show } from "solid-js";
import { worstTone } from "../../lib/view.js";

export function QuotaBar(props: {
  readonly label: string;
  readonly percent: number | undefined;
  readonly detail: string;
  readonly accounts: ReadonlyArray<{ name: string; percent: number | undefined }>;
}) {
  const frac = () => Math.min(1, Math.max(0, props.percent ?? 0));
  const color = () => {
    const t = worstTone(props.percent);
    return t === "danger" ? "#f87171" : t === "warning" ? "#fbbf24" : "#4ade80";
  };
  return (
    <div class="ockq:flex ockq:w-full ockq:flex-col ockq:gap-1">
      <div class="ockq:flex ockq:justify-between ockq:text-xs">
        <span class="ockq:font-semibold">{props.label}</span>
        <span>
          {props.percent === undefined ? "-" : `${Math.round(props.percent * 100)}%`} ·{" "}
          {props.detail}
        </span>
      </div>
      <div class="ockq:flex ockq:h-2 ockq:overflow-hidden ockq:rounded ockq:bg-current/15">
        <div style={{ width: `${frac() * 100}%`, background: color() }} />
      </div>
      <Show when={props.accounts.length > 1}>
        <div class="ockq:text-[11px] ockq:opacity-70">
          <For each={props.accounts}>
            {(account) => (
              <div>
                {account.name}:{" "}
                {account.percent === undefined ? "-" : `${Math.round(account.percent * 100)}%`}
              </div>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}
