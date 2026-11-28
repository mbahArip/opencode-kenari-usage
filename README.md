# opencode-kenari-usage

> [!WARNING]
> Work in progress — expect breaking changes. APIs, config shape, and UI are not stable yet.

Kenari quota tracker for OpenCode Desktop. Three composer pills show the weekly and monthly quota burn with reset countdowns; the third opens a usage-detail popover (plan, week/month pace, top models, credits). Side panel shows combined local usage.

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

Then run `bun install && bun run build`, and `bun run dev` for watch-mode rebuilds.

`options.config` overrides the config path (default `~/.config/opencode/oc-kenari-quota.json`).

## Config

Copy `quota.example.json` to `~/.config/opencode/oc-kenari-quota.json`. Secrets via `${env:NAME}`:

```sh
[System.Environment]::SetEnvironmentVariable("KENARI_API_KEY", "kn-...", "User")
```

Restart OpenCode after setting User env vars.

## Layout

- `src/index.ts` — server part, registers `snapshot` RPC
- `src/gui.tsx` — gui-experimental entry
- `src/rpc.ts` — portable RPC contract (`@opencode/plugin/rpc` + JsonSchema doc)
- `src/lib/` — reusable runtime code: `config.ts`, `kenari.ts`, `auth.ts` (bearer), `usage.ts`, `rates.ts`, `path.ts`, `view.ts` (pure view helpers)
- `src/types/` — effect schemas + shared interfaces (`config.ts`, `snapshot.ts`)
- `src/ui/` — Solid views: `definition.ts`, `window.tsx`, `components/` (reusable), `modules/pill/`, `modules/panel/`
- `src/styles/ockq.css` — Tailwind utilities (prefixed `ockq:`, no preflight)

## UI behavior

- **Weekly pill** — percent-of-budget chart of the week budget used (green <60%, yellow <75%, orange <90%, red ≥90%), tone (success/warning/danger) on the capsule, label `Weekly (23%)`. Display-only.
- **Monthly pill** — same chart for the month budget, label `Monthly (21%)`. Display-only.
- **Usage Detail pill** — Kenari mark; opens the popover. Turns danger when the whole Kenari fetch failed.
- Popover: Kenari icon with a range select (`today`/`24h`/`7d`/`30d`, default `24h`); today/range stat table (requests, tokens, cache hit, usage price, saved); a requests-per-bucket bar chart (TanStack Charts, `@tanstack/charts`) whose native tooltip shows the bucket time in the user's local timezone and the request count; weekly and monthly quota sections with pace markers; Github and dashboard links. Total failure shows an empty state with retry. Countdowns refresh every 60s.
- Side panel: combined local usage, provider-colored stacked bar, model rows.

## Config notes

`usageRange` and `pill` were removed from the config schema in this iteration; the popover range is UI state now.
