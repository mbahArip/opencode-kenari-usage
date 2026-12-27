# oc-kenari-usage

![oc-kenari-usage banner](public/banner.png)

kenari quota, usage and model catalog plugin for [OpenCode](https://opencode.ai) (V2 plugin API). Track weekly and monthly quota burn, inspect usage, browse the live model catalog, and sync kenari models into OpenCode.

https://github.com/user-attachments/assets/placeholder-promo-video

> Replace the link above with the uploaded promo video URL (`public/promo.mp4`, ~5 MB exceeds GitHub's in-repo video preview, so attach it to a release or issue to get a playable `user-attachments` link).

## Install

Requires OpenCode 2.x with plugin support; the composer pill, popovers and right panel need OpenCode Desktop.

```sh
opencode plugin add oc-kenari-usage
```

Or pin a version, or follow `main` from GitHub:

```sh
opencode plugin add oc-kenari-usage@1.1.0
opencode plugin add github:mbahArip/opencode-kenari-usage#main
```

Or in config:

```jsonc
// ~/.config/opencode/opencode.jsonc
{
  "plugins": ["oc-kenari-usage"]
}
```

SSH works too: `opencode plugin add git+ssh://git@github.com/mbahArip/opencode-kenari-usage.git#main`.

For local development, clone the repo and point at the directory instead:

```jsonc
{ "plugins": [{ "package": "C:/path/to/oc-kenari-usage" }] }
```

Then run `bun install`. The GUI part is loaded directly by OpenCode Desktop; there is no build step.

## Configuration

Everything is configured in OpenCode Desktop under **Settings → kenari**, grouped into four sections:

**Account**

- **API key** — a `kn-…` key from the [kenari dashboard](https://kenari.id/keys), stored with the plugin in `ctx.storage`. Only a preview (`kn-…1234`) is ever sent to the GUI.
- **Get an API key** — opens the kenari API keys page.

**Display**

- **Language** — English or Bahasa Indonesia.
- **Currency** — System (follows the app language), USD or IDR. kenari's `usd_idr_rate` converts prices.
- **Quota display** — Ring or Bar for the weekly and monthly quota pills.
- **Quota fill** — Remaining (`100% → 0%`, drains as quota is used) or Used (`0% → 100%`).
- **Pace rate precision** — 1 or 2 decimals for the current/safe daily rates.

**Usage views** (applied immediately)

- **Catalog view** — Table or Rows (default Rows).
- **Chart metric** — Requests or Cost.
- **Usage range** — Today, 7 days (default) or 30 days.
- **Popover range** — Today, 24 hours (default), 7 days or 30 days.
- **Panel tab** — Usage (default) or Models.

**Sync**

- **Refresh interval** — quota refresh cadence in seconds (15–300, default 45). Usage logs, daily series and the catalog sync every 15 minutes; quota also refreshes right after session activity (2s debounce, 10s floor). Requests share a scheduler that stays under kenari's 60 req/min budget and honours `Retry-After`.
- **OpenCode models** — sync the live kenari catalog into OpenCode's model picker (keeps custom `route/` and `byok/` models, catalog wins on matching ids).

## UI behavior

- **Composer** — Usage button (opens the popover), mascot with state tooltips, weekly/monthly quota indicators (Ring or Bar, tinted by threshold), notifications bell with unread dot, and settings button. When a kenari model is selected, a toolbar shows modalities, promo badge, and input/output pricing.
- **Popover** — plan and balance, range picker, requests/tokens/cache-hit/price/saved stats (price marked estimated when catalog-priced deltas are applied between syncs), weekly and monthly quota bars with pace card and weekly reset status, quota sync freshness.
- **Right panel** — Usage tab: chart (range/metric toggles, cached freshness, prorated estimated note), stat cards, load-error row, provider usage bar, and per-model rows. Models tab: searchable catalog, table or rows view, sortable columns, provider icons and brand colors, promo badges, and click-to-switch model selection.
- **Settings → kenari** — grouped account/display/usage-views/sync sections with search entries.
- **Notifications** — system notices for data-load or model-sync failures with history (cleared after 7 days).

- **Attribution** — Quota, usage and pricing data come from the kenari API. Model names, providers and prices come from the kenari catalog. The kenari mark and Nari artwork are used with permission from the kenari team. Provider logos are trademarks of their respective owners, shown only to identify each model.

## Data

- kenari usage is the anchor; local OpenCode sessions add live token counts and catalog-priced cost estimates between the 15-minute syncs. Non-kenari providers are excluded from kenari totals.
- Usage series, catalog, notifications and settings persist in plugin-scoped `ctx.storage`; only the API key preview leaves the server.
- No writes to `opencode.json` or `opencode.db`: provider models are applied through OpenCode's in-memory provider transform.

## Layout

- `index.ts` — plugin setup, RPC handlers, session event subscription (loaded by the OpenCode server with Bun)
- `rpc.ts` — typed RPC contract (`snapshot`, `getSettings`, `saveSettings`, `refresh`, `updateModels`, `markNotificationsSeen`) and `dataChanged` event
- `lib/` — server logic
  - `kenari.ts` — rate-limit-aware kenari resource fetchers + public catalog/pricing parser
  - `poller.ts` — tiered poller (quota/balance fast, 15-min usage/log/daily/catalog, 30s local), event-driven quota and local triggers, backoff
  - `hybrid.ts` — merges kenari usage blocks with catalog-priced local deltas
  - `payload.ts` — builds the snapshot view-model
  - `config.ts` — settings persisted in `ctx.storage`
  - `catalog-cache.ts`, `series-cache.ts` — persisted caches with lenient parsing
  - `models.ts` — maps the catalog to an OpenCode provider + models and merges existing user models
  - `view.ts` — pure pace-projection math
  - `ratelimit.ts` — shared priority request scheduler with `Retry-After` lock
  - `notifications.ts`, `usage.ts`, `path.ts`, `auth.ts`, `backtest.ts`
- `types/` — server-side config and snapshot types
- `test/` — server logic tests (`bun test`)
- `gui/` — OpenCode Desktop GUI part (contract 1.22)
  - `plugin.toml` — manifest (`network`, `server-rpc` capabilities)
  - `init.ts` — composer slot, popovers, right panel, settings page
  - `components/` — `state.ts` (RPC client, signals, toasts, events), `format.ts`, `i18n.ts`, `components.ts`, `types.ts`, `cost.ts`, `mascot.ts`
  - `views/` — `composer.ts`, `popover.ts`, `panel.ts`, `usage.ts`, `catalog.ts`, `notifications.ts`, `settings.ts`
  - `icons/` — kenari mark, provider icons and mascot GIFs
- `public/` — README banner and promo video source (not shipped in the package)
- `scripts/` — dev tooling (`backtest.ts`)

## Development

```sh
bun install
bun test
bun run check
bunx tsc --noEmit -p gui/tsconfig.json
```

## License

MIT
