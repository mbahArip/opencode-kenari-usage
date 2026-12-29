# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.2.0] - 2026-12-29

### Added

- Cache read/write prices in the composer Input/Output price tooltips, with struck-through regular prices when discounted.
- Cache read/write prices in the model catalog: a second line on each rows-view entry, and separate sortable columns in table view.
- Discount badges on discounted kenari models in the OpenCode model picker.
- README feature screenshots for composer, pace, usage, catalog and mascot.

### Changed

- Composer toolbar now places input modalities on the left and keeps the discount badge and input/output pricing on the right.
- Missing cache prices render as `—`; the rows cache line is hidden when both cache prices are unavailable.
- Composer shows the already-discounted kenari price alongside the struck-through regular price instead of applying the discount twice.

### Fixed

- Promo parsing now recognizes kenari's `percent_off` field, in addition to deriving the discount from the original price.

## [1.1.0] - 2026-12-27

### Added

- About/attribution group in Settings with the plugin version, author, repository and website links.
- Settings hero and attribution section for kenari API/catalog data and artwork credits.
- `kenari-bw` mark and ink-styled kenari provider chip for media-kit compliance.
- README banner, feature screenshots, absolute asset URLs, and install/development documentation.

### Changed

- Renamed plugin id `ockq` to `ocku`; existing settings and stored API keys reset on upgrade, so re-enter the API key.
- Lowercase `kenari` branding sweep, settings page title, and media-kit compliance across UI copy and icons.
- Removed automated favicon/icon sync workflow and the legacy `gui/icons/provider/kenari.svg`.
- Simplified README around feature screenshots and absolute asset links.

## [1.0.0] - 2026-12-27

### Added

- Initial public release of the kenari quota, usage and model catalog plugin for OpenCode 2.x Desktop.
- Live weekly/monthly quota indicators in the composer, popover, and right-hand usage panel.
- Usage analytics with requests, tokens, cache hits, cost, per-model breakdowns and daily chart.
- Hybrid local-first usage: kenari usage is the anchor, local sessions add catalog-priced estimates between 15-minute syncs.
- Event-driven quota refresh after session activity with a shared rate-limit scheduler and `Retry-After` handling.
- Pace projection comparing current and safe daily burn rates, with a backtest harness.
- Searchable model catalog with table/rows views, pricing, promos, provider icons and click-to-switch.
- Sync of the kenari catalog into OpenCode's model picker while preserving `route/` and `byok/` models.
- Grouped settings, view defaults, API key management, notifications, session mascot states and English/Bahasa Indonesia UI.
- npm and GitHub distribution metadata, MIT license, CI workflow and prepublish checks.

[1.2.0]: https://github.com/mbahArip/opencode-kenari-usage/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/mbahArip/opencode-kenari-usage/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/mbahArip/opencode-kenari-usage/releases/tag/v1.0.0
