# Changelog

All notable changes to this project are documented here. This project adheres to
[Semantic Versioning](https://semver.org/).

## [1.2.0] - 2026-12-17
- ChainLens engine 5.2.0: every check of ChainLens 4 is restored, with bot activity and trade patterns as 30 of 100 points for all tokens.
- 19 more chains, and a reduced scan for any other chain on DexScreener.
- New checks for liquidity lockers, holder groups, deceptive burns and organic volume.
- The report starts with a summary in plain words.

## [1.1.0] - 2026-12-17
- ChainLens engine 5.1.0 with full bot analysis: wash trading, trades per wallet, timers, identical sizes and sandwich attacks.
- New report sections for bot activity and ten scam patterns.
- More contract, liquidity and market checks, and trade data from the blockchain when GeckoTerminal is down.

## [1.0.0] - 2026-12-17
- New ChainLens engine 5.0.0, the same readable source files as the ChainLens website.
- Sells are simulated with real holders on every supported EVM chain.
- Finds the wallet behind launchpad tokens and shows proven rug pulls from the ChainLens creator registry.
- Added Robinhood Chain, Arbitrum, Polygon, Optimism and Avalanche.
- Missing data lowers coverage instead of counting as safe.
- Public CORS proxies and discontinued data sources are no longer used.
- Several scanners can be placed on one page. The feed shows its last good list when its source is down.

## [0.1.0] - 2026-07-01
### Added
- Token Safety Scanner powered by the open-source ChainLens engine (run headless in the
  browser), rendered in the plugin's own UI so the score matches the ChainLens site.
- New Tokens feed widget with ETH / BASE / BNB / SOL tabs, backed by a server-side
  GeckoTerminal REST endpoint with caching and rate limiting.
- Dark / Light / Auto themes, selectable in settings or per block.
- Full-width, self-contained UI with no external fonts or CDNs.
- Shortcodes `[chainlens]` and `[chainlens_feed]`, plus matching blocks.
