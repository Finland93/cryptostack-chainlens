=== CryptoStack ChainLens ===
Contributors: axndata
Tags: crypto, token scanner, honeypot, blockchain, defi
Requires at least: 6.4
Tested up to: 7.0
Requires PHP: 7.4
Stable tag: 1.2.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

A crypto token safety scanner and a live new-tokens feed for your site. Instant on-chain risk reports, powered by the open-source ChainLens engine.

== Description ==

**CryptoStack ChainLens** adds two lightweight, self-contained crypto widgets to any page or post:

1. **Token Safety Scanner** — a visitor pastes a token contract address and gets an instant risk report: a 0-100 trust score, a plain-language verdict, a per-category score breakdown, detected red flags, key market data and links. The chain is auto-detected.
2. **New Tokens Feed** — a live list of newly listed tokens with one tab per supported chain. If the scanner is on the same page, clicking a token scans it instantly.

The scanner is powered by the **open-source ChainLens analysis engine** ( https://github.com/Finland93/ChainLens ), run directly in the visitor's browser. Because it is the same engine, **the score matches the ChainLens website exactly**. The plugin wraps that engine in its own clean, purpose-built interface - it is **not** an iframe and does not embed the ChainLens website.

There is no signup, no API key configuration, and no wallet connection.

= What the scanner reports =

* A **0-100 trust score** with the engine's verdict (Low / Moderate / Elevated / High / Extreme risk).
* A **per-area breakdown**: bot activity, trade patterns, selling, contract powers, creator history, holders, liquidity, market behaviour and public presence.
* **Data coverage**: how many checks could be completed. Missing data never counts as safe.
* **Findings with evidence**, such as blocked sells, withdrawable liquidity and earlier rug pulls by the same creator, with a link to the proving transaction where one exists.
* **Market data**: price, liquidity, market cap / FDV, 24h volume, holder count and pair age.
* Links to the token on DexScreener and the relevant block explorer.

Supported chains: **Solana, Ethereum, BNB Chain, Base, Robinhood Chain, Arbitrum, Polygon, Optimism and Avalanche**, and Monad, Berachain, Sonic, Linea, Scroll, Blast, Mantle, zkSync Era, Cronos, Gnosis, Unichain, World Chain, Abstract, HyperEVM, Plasma, Ink, Soneium, PulseChain and opBNB.

= Part of CryptoStack =

CryptoStack ChainLens is part of the CryptoStack family of WordPress plugins for crypto creators, alongside CryptoStack Donations.

= External services =

This plugin relies on third-party services to build its reports. No API keys are required, and the plugin adds no advertising or tracking.

**Scanner (runs in the visitor's browser).** When a visitor scans a token, their browser queries public blockchain-data APIs directly. Only the token address being scanned is sent. The APIs are:

* DexScreener - https://api.dexscreener.com - market data and chain detection. Terms: https://docs.dexscreener.com/ Privacy: https://dexscreener.com/privacy-policy
* GeckoTerminal - https://api.geckoterminal.com - pools and recent trades. https://www.geckoterminal.com/
* GoPlus Security - https://api.gopluslabs.io - contract, token and wallet security data. https://gopluslabs.io/
* Honeypot.is - https://api.honeypot.is - sell simulation (Ethereum, BNB Chain, Base). https://honeypot.is/
* Jupiter - https://lite-api.jup.ag - Solana price comparison, holder count and organic volume. https://jup.ag/
* RugCheck - https://api.rugcheck.xyz - Solana token risk. https://rugcheck.xyz/
* CoinGecko - https://api.coingecko.com - listing check. https://www.coingecko.com/en/api
* Sourcify - https://sourcify.dev - public source code and deployer lookup. https://sourcify.dev/
* Blockscout - https://eth.blockscout.com and https://explorer.optimism.io - open block explorer data. https://www.blockscout.com/
* Public blockchain RPC nodes (publicnode.com, 1rpc.io, mevblocker.io, blastapi.io, bnbchain.org, drpc.org, base.org, chain.robinhood.com, arbitrum.io, optimism.io, avax.network, solana.com, and the public nodes of the additional chains listed in engine/<version>/chains.js) - read-only blockchain queries and sell simulation. Only the nodes of the scanned chain are used.
* AllOrigins - https://api.allorigins.win - a proxy used only when GeckoTerminal refuses a direct request. https://allorigins.win/
* De.Fi - https://public-api.de.fi (EVM), Solscan - https://public-api.solscan.io and Birdeye - https://public-api.birdeye.so (both Solana) - additional security and holder data when these services accept keyless requests. https://de.fi/ https://solscan.io/ https://birdeye.so/
* ChainLens creator registry - https://raw.githubusercontent.com/Finland93/ChainLens/data/flags.json, with https://cdn.jsdelivr.net as a fallback - a public list of creator wallets with proven rug pulls. The list is downloaded as a whole, so the scanned token is not sent. https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement and https://www.jsdelivr.com/terms/privacy-policy

If one source is down, the scanner uses another one and lowers the shown data coverage.

**New Tokens feed (runs on your server).** To build the feed, your server requests newly created pools from GeckoTerminal ( https://api.geckoterminal.com ). Results are cached briefly and requests are rate-limited.

= Disclaimer =

This tool is for research and does **not** constitute financial advice. No score guarantees a token's safety or profitability, and automated checks can be incomplete or wrong. Cryptocurrency carries significant risk, including total loss of capital. Always do your own research.

== Installation ==

1. Upload the plugin files to `/wp-content/plugins/cryptostack-chainlens`, or install through the **Plugins** screen in WordPress.
2. Activate the plugin through the **Plugins** screen.
3. Add the **ChainLens Token Scanner** block (or `[chainlens]`) and/or the **ChainLens New Tokens** block (or `[chainlens_feed]`) to any page, post or widget area.
4. (Optional) Visit **Settings - CryptoStack ChainLens** to set the feed's default tab.

== Frequently Asked Questions ==

= Does the score match the ChainLens website? =

Yes. The scanner runs the same open-source ChainLens analysis engine in the visitor's browser, so the resulting score is identical.

= How do I add the widgets? =

Use the **ChainLens Token Scanner** and **ChainLens New Tokens** blocks, or the `[chainlens]` and `[chainlens_feed]` shortcodes.

= Can I scan a specific token automatically? =

Yes: `[chainlens token="0x..."]` scans that token on page load.

= Can visitors scan tokens from the feed? =

Yes, when the feed and the scanner are on the same page. Clicking a token in the feed fills the scanner and runs it.

= Where is the source code? =

Everything in the plugin is readable source. The engine in `engine/` is copied from `core/` in https://github.com/Finland93/ChainLens.

= Does it need an API key? =

No. It uses public APIs that do not require keys.

= Does it collect visitor data? =

No. The plugin adds no tracking and stores no analysis data beyond a short-lived server-side cache of the public feed. Only the token address a visitor enters is sent to the data providers listed above.

= Which blockchains are supported? =

Solana, Ethereum, BNB Chain, Base, Robinhood Chain, Arbitrum, Polygon, Optimism and Avalanche. The scanner also covers Monad, Berachain, Sonic, Linea, Scroll, Blast, Mantle, zkSync Era, Cronos, Gnosis, Unichain, World Chain, Abstract, HyperEVM, Plasma, Ink, Soneium, PulseChain and opBNB, and runs a reduced set of checks on other chains that DexScreener lists.

== Screenshots ==

1. The scanner widget, ready for a token address.
2. A completed report: trust score, verdict, score breakdown, red flags and market data.
3. The New Tokens feed with one tab per chain.
4. The block settings panel in the editor.

== Changelog ==

= 1.2.0 =
* ChainLens engine 5.2.0: every check of ChainLens 4 is restored, with bot activity and trade patterns as 30 of 100 points for all tokens.
* 19 more chains, and a reduced scan for any other chain on DexScreener.
* New checks for liquidity lockers, holder groups, deceptive burns and organic volume.
* The report starts with a summary in plain words.

= 1.1.0 =
* ChainLens engine 5.1.0 with full bot analysis: wash trading, trades per wallet, timers, identical sizes and sandwich attacks.
* New report sections for bot activity and ten scam patterns.
* More contract, liquidity and market checks, and trade data from the blockchain when GeckoTerminal is down.

= 1.0.0 =
* New ChainLens engine 5.0.0, the same readable source files as the ChainLens website.
* Sells are simulated with real holders on every supported EVM chain.
* Finds the wallet behind launchpad tokens and shows proven rug pulls from the ChainLens creator registry.
* Added Robinhood Chain, Arbitrum, Polygon, Optimism and Avalanche.
* Missing data lowers coverage instead of counting as safe.
* Public CORS proxies and discontinued data sources are no longer used.
* Several scanners can be placed on one page. The feed shows its last good list when its source is down.

= 0.1.0 =
* Initial release.
* Token Safety Scanner powered by the open-source ChainLens engine (run headless in the browser), rendered in the plugin's own UI so the score matches the ChainLens site.
* New Tokens feed widget with ETH / BASE / BNB / SOL tabs, backed by a server-side GeckoTerminal REST endpoint with caching and rate limiting.
* Shortcodes `[chainlens]` and `[chainlens_feed]`, plus matching blocks. No iframe, no external site embed.

== Upgrade Notice ==

= 1.0.0 =
New analysis engine that fixes false "safe" results. Recommended for everyone.

= 0.1.0 =
Initial release.
