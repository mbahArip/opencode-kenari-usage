# oc-kenari-usage

![kenari Usage for OpenCode](https://raw.githubusercontent.com/mbahArip/opencode-kenari-usage/main/public/banner.png)

kenari quota, usage and models inside [OpenCode](https://opencode.ai).

## Install

Needs OpenCode 2.x Desktop. Pick one:

```sh
# from npm
opencode plugin add oc-kenari-usage

# from GitHub
opencode plugin add github:mbahArip/opencode-kenari-usage#main
```

Or add it to `opencode.jsonc`:

```json
{ "plugins": ["oc-kenari-usage"] }
```

Then paste your [kenari API key](https://kenari.id/keys) in Settings → kenari Usage.

## Features

### Composer bar

Weekly and monthly quota, plus the price and discount of the selected kenari model.

<img src="https://raw.githubusercontent.com/mbahArip/opencode-kenari-usage/main/public/features/composer.png" width="600" alt="Composer bar">

### Pace

Compares your daily burn rate with the safe rate and warns you before quota runs out.

<img src="https://raw.githubusercontent.com/mbahArip/opencode-kenari-usage/main/public/features/pace.png" width="360" alt="Pace">

### Usage breakdown

Requests, cost, tokens and cache hits over time, with details per model.

<img src="https://raw.githubusercontent.com/mbahArip/opencode-kenari-usage/main/public/features/usage.png" width="440" alt="Usage breakdown">

### Model catalog

Browse kenari models with their prices, load them into OpenCode, and click one to switch.

<img src="https://raw.githubusercontent.com/mbahArip/opencode-kenari-usage/main/public/features/models.png" width="320" alt="Model catalog">

### Mascot

Nari shows what your session is doing.

<img src="https://raw.githubusercontent.com/mbahArip/opencode-kenari-usage/main/public/features/mascot.gif" width="560" alt="Mascot">

## Development

Needs [Bun](https://bun.sh) 1.5+.

```sh
git clone https://github.com/mbahArip/opencode-kenari-usage.git
cd opencode-kenari-usage
bun install
```

Add your local folder to `opencode.jsonc`:

```jsonc
{ "plugins": [{ "package": "C:/path/to/opencode-kenari-usage" }] }
```

Check your changes with `bun test`, `bun run check` and `bun run typecheck`. Code rules are in [AGENTS.md](https://github.com/mbahArip/opencode-kenari-usage/blob/main/AGENTS.md).

## Credits

Data comes from the kenari API. The kenari mark and Nari artwork are used with permission from the kenari team. Provider logos belong to their owners.

## License

MIT
