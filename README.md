# opencode-kenari-usage

> [!WARNING]
> Work in progress — expect breaking changes. APIs, config shape, and UI are not stable yet.

Kenari quota tracker for OpenCode Desktop. Composer pill always shows Kenari week/month quota chips; click opens a popover (plan hero, quota bars, model usage). Side panel shows combined local usage.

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

- Pill capsule: `Kenari ・ {W46% - 3d} ・ {M11% - 14d}`, always visible. Falls back to today's local spend when quota data is unavailable.
- Pill popover: plan hero, quota bars, kenari model usage rows, `updated Xm ago` footer.
- Side panel: combined usage only, provider-colored stacked bar, model rows.
