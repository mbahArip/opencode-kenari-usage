# oc-kenari-usage

![oc-kenari-usage banner](public/banner.png)

kenari quota, usage and model catalog plugin for [OpenCode](https://opencode.ai) (V2 plugin API). Track weekly and monthly quota burn, inspect usage, browse the live model catalog, and sync kenari models into OpenCode.

https://github.com/user-attachments/assets/placeholder-promo-video

> Replace the link above with the uploaded promo video URL. GitHub doesn't render video from repo-relative paths, so attach `public/promo.webm` to a release (or paste it into an issue comment) and use the `user-attachments` URL it generates. Keep `public/promo.webm` in the repo as the source file.

## Install

Requires OpenCode 2.x. The composer pill, popovers and right panel need OpenCode Desktop.

**1. Install the plugin** (pick one):

```sh
opencode plugin add oc-kenari-usage
```

```sh
# Pin a version
opencode plugin add oc-kenari-usage@1.1.0
```

```sh
# Or follow main from GitHub
opencode plugin add github:mbahArip/opencode-kenari-usage#main
```

Or add it to config (`~/.config/opencode/opencode.jsonc` for global, or a project `opencode.jsonc`):

```jsonc
{
  "plugins": ["oc-kenari-usage"]
}
```

**2. Add your API key.** Open OpenCode Desktop → **Settings → kenari Usage** → paste a `kn-…` key from the [kenari dashboard](https://kenari.id/keys) and save. [Get a key here](https://kenari.id/keys) if you don't have one yet.

**3. Done.** The composer pill shows your weekly/monthly quota, the popover shows usage stats, and the right panel has the full breakdown.

To update later: `opencode plugin update oc-kenari-usage` (or `opencode plugin update` for everything).

## Features

- **Quota at a glance** — weekly and monthly quota pills in the composer with used/left % and reset countdown tooltips. Ring or bar style, your choice.
- **Pace projection** — current vs safe daily burn rate with on-track / tight / will-exceed status, so you know before the quota runs out.
- **Usage analytics** — requests/tokens/cache-hit/cost stats per range (today, 24h, 7d, 30d), per-day cost charts, and per-model breakdowns with provider colors.
- **Live hybrid usage** — kenari's synced totals are the anchor; your local session activity adds catalog-priced cost estimates between the 15-minute syncs, so numbers move in seconds, not quarters of an hour.
- **Model catalog** — searchable live catalog with pricing, context windows, promos, free/included badges, and one-click sync into OpenCode's model picker (your custom `route/` and `byok/` models are preserved).
- **Composer toolbar** — when a kenari model is selected, see its modalities, promo status, and input/output pricing right above the composer.
- **Bilingual** — full English and Bahasa Indonesia UI.

## Configuration

Everything lives under **Settings → kenari Usage**:

- **Account** — API key plus a link to the kenari API keys page. The key is stored with the plugin in server-side `ctx.storage`; the GUI only ever sees a `kn-…1234` preview. Raw keys are never logged or sent anywhere except kenari over HTTPS.
- **Display** — language (English/Bahasa Indonesia), currency (System/USD/IDR via kenari's `usd_idr_rate`), quota pill style (Ring/Bar), quota fill direction, pace-rate precision.
- **Usage views** — defaults for catalog view, chart metric, usage range, popover range and panel tab. Applied immediately when saved.
- **Sync** — quota refresh cadence in seconds (15–300, default 45). Usage logs, daily series and the catalog sync every 15 minutes; quota also refreshes right after session activity (2s debounce, 10s floor). Requests share a scheduler that stays under kenari's 60 req/min budget and honours `Retry-After`. The **OpenCode models** button syncs the live kenari catalog into OpenCode's model picker (keeps custom `route/` and `byok/` models, catalog wins on matching ids).
- **Attribution** — data and artwork credits (see below).

## UI tour

- **Composer** — Usage button (opens the popover), mascot with state tooltips, weekly/monthly quota indicators (Ring or Bar, tinted by threshold), notifications bell with unread dot, and settings button. When a kenari model is selected, a toolbar shows modalities, promo badge, and input/output pricing.
- **Popover** — plan and balance, range picker, requests/tokens/cache-hit/price/saved stats (price marked estimated when catalog-priced deltas are applied between syncs), weekly and monthly quota bars with pace card and weekly reset status, quota sync freshness.
- **Right panel** — Usage tab: chart (range/metric toggles, cached freshness, prorated estimated note), stat cards, load-error row, provider usage bar, and per-model rows. Models tab: searchable catalog, table or rows view, sortable columns, provider icons and brand colors, promo badges, and click-to-switch model selection.
- **Notifications** — system notices for data-load or model-sync failures with history (cleared after 7 days).

## Data & privacy

- kenari usage is the anchor; local OpenCode sessions add live token counts and catalog-priced cost estimates between the 15-minute syncs. Non-kenari providers are excluded from kenari totals.
- Usage series, catalog, notifications and settings persist in plugin-scoped `ctx.storage`; only the API key preview leaves the server.
- No writes to `opencode.json` or `opencode.db`: provider models are applied through OpenCode's in-memory provider transform.

## Attribution

Quota, usage and pricing data come from the kenari API. Model names, providers and prices come from the kenari catalog. The kenari mark and Nari artwork are used with permission from the kenari team. Provider logos are trademarks of their respective owners, shown only to identify each model.

## Development

Prerequisites: [Bun](https://bun.sh) 1.5+, git. Clone the repo and install:

```sh
git clone https://github.com/mbahArip/opencode-kenari-usage.git
cd opencode-kenari-usage
bun install
```

Point OpenCode at your checkout while developing:

```jsonc
{ "plugins": [{ "package": "C:/path/to/oc-kenari-usage" }] }
```

The GUI part is loaded directly by OpenCode Desktop; there is no build step.

### Commands

```sh
bun test                                # unit tests
bun run check                           # biome lint + format (writes fixes)
bun run typecheck                       # server tsc + gui tsc
bun C:\Windows\Temp\opencode\gui-smoke.mjs  # GUI smoke test (see below)
bun scripts/backtest.ts                 # pace-projection backtest (needs KENARI_API_KEY)
```

### Promo assets

`public/banner.png` is the README banner. `public/promo.webm` is the promo video source — GitHub can't preview repo-relative video, so the README links a `user-attachments` URL instead. When the video changes, re-attach it to a release (or an issue comment) and update the link at the top of this README. Neither file ships in the npm package (`files` allowlist in `package.json`).

### GUI smoke test

`C:\Windows\Temp\opencode\gui-smoke.mjs` renders every view against a fixture snapshot with mocked host services. It lives outside the repo (personal tooling); keep its fixture in sync when the snapshot shape changes (`version`, `usageMeta`, new settings keys). A run is green when it prints `SMOKE OK`.

### Layout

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

### Conventions

- TypeScript rules live in `AGENTS.md` (strict: no `any`, `import type`, no inline casts, etc.) and are enforced by `bun run check` + `bun run typecheck`.
- GUI code must never import `bun:*`/`node:*` or use host-missing globals (`Intl`); use the `I18n` service. `lib/view.ts` stays dependency-free.
- All user-facing strings go through `gui/components/i18n.ts` in both `en` and `id`; never hardcode UI copy.
- Brand rule from the [kenari media kit](https://kenari.id/en/docs/media-kit): always lowercase `kenari` (prose, UI, package display names). Code identifiers (`KenariPlan`, `KenariError`) keep PascalCase. Never place Nari's head on a brick/red background.
- `package.json` and `gui/plugin.toml` versions must stay in sync; releases are git tags (`v1.1.0`) plus manual `npm publish`.

## License

MIT
