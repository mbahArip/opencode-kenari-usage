# opencode-kenari-usage

> [!WARNING]
> Work in progress — expect breaking changes. APIs, config shape, and UI are not stable yet.

Kenari quota tracker for OpenCode Desktop (V2 plugin API). Track weekly and monthly quota burn, inspect usage, browse the live model catalog, and sync Kenari models into OpenCode.

## Install

```sh
opencode plugin add github:mbahArip/opencode-kenari-usage
```

Or pin it in config to follow `main`:

```jsonc
// ~/.config/opencode/opencode.json
{ "plugins": ["github:mbahArip/opencode-kenari-usage#main"] }
```

For local development, clone the repo and point at the directory instead:

```jsonc
{ "plugins": [{ "package": "C:/path/to/opencode-kenari-usage" }] }
```

Then run `bun install`. The GUI part is loaded directly by OpenCode Desktop; there is no build step.

## Configuration

Everything is configured in OpenCode Desktop under **Settings → Kenari**:

- **API key** — a `kn-…` key from the [Kenari dashboard](https://kenari.id), stored with the plugin.
- **Language** — English or Bahasa Indonesia.
- **Currency** — System (follows the app language), USD or IDR. Kenari's own `usd_idr_rate` converts prices.
- **Indicator fill** — Remaining (default: `100% → 0%`, drains as quota is used) or Used (`0% → 100%`, fills as quota is used).
- **Pace rate precision** — 1 or 2 decimals for the current/safe daily rates (default 2).
- **Refresh interval** — quota and usage polling cadence in seconds (15–300, default 45). Stays inside Kenari's 60 req/min usage budget; `Retry-After` is respected.
- **Quota alerts** — toast when weekly or monthly usage crosses 80%, 90% or 100%.

## Layout

- `index.ts` — plugin setup, RPC handlers, session event subscription (loaded by the OpenCode server with Bun)
- `rpc.ts` — typed RPC contract (`snapshot`, `getSettings`, `saveSettings`, `refresh`, `updateModels`) and events
- `lib/` — server logic
  - `kenari.ts` — rate-limit-aware Kenari resource fetchers + public catalog/pricing parser
  - `poller.ts` — tiered poller (fast quota/usage, slow log/daily/catalog, event-driven local usage)
  - `payload.ts` — builds the locale/currency-ready snapshot view-model
  - `config.ts` — settings stored in plugin-scoped `ctx.storage`
  - `models.ts` — maps the model catalog to an OpenCode provider + models
  - `view.ts` — pure pace-projection and formatting math
  - `ratelimit.ts` — shared priority request scheduler (quota/usage first, 429 Retry-After lock)
  - `usage.ts`, `path.ts`, `auth.ts`, `backtest.ts`
- `types/` — server-side config and snapshot types
- `test/` — server logic tests (`bun test`)
- `gui/` — OpenCode Desktop GUI part (contract 1.22)
  - `plugin.toml` — manifest (`network`, `server-rpc` capabilities)
  - `init.ts` — composer slot, popover, right panel, settings page
  - `components/` — `state.ts` (RPC client, signals, toasts, events), `format.ts`, `i18n.ts`, `types.ts`, `components.ts`
  - `views/` — `composer.ts`, `popover.ts`, `panel.ts`, `catalog.ts`, `settings.ts`
  - `icons/kenari.svg` — synced by `bun run icon:sync`
- `scripts/` — dev tooling (`backtest.ts`, `sync-icon.ts`)

## UI behavior

- **Composer** — a slot above the composer with the Usage button (opens the popover), settings button, and Weekly/Monthly quota indicators (Ring or Bar) tinted by threshold, with hover tooltip showing used/left % and reset countdown.
- **Popover** — Kenari mark (bundled in `gui/icons/kenari.svg`, synced with `bun run icon:sync`), range picker (`today`/`24h`/`7d`/`30d`), plan and balance, requests/tokens/cache/price/saved stats, weekly and monthly quota bars + pace card (current rate, safe rate, projection).
- **Right panel** — Usage tab (stat cards, provider bar, per-model rows) and Models tab (searchable live catalog with summary badges, rank, plan inclusion, currency-aware pricing, discounts, filters, and an "Update Kenari models" button that syncs the provider into OpenCode).
- **Settings → Kenari** — API key, language, currency, indicator style, indicator fill, pace precision, refresh interval, quota alerts, model sync.
- **Notifications** — in-app toasts for quota thresholds and model sync results.
