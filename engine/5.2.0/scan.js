/** The one entry point used by every product (web app, WordPress plugin, collector, CLI): scan(address) -> plain data. */
import { CHAINS, getChain, parseAddress, isDead } from './chains.js';
import { Net, sleep } from './net.js';
import { Rpc, word } from './evm.js';
import * as S from './sources.js';
import { simulateTrading } from './simulate.js';
import { inspectContract } from './contract.js';
import { findLauncher, profileCreator, creatorPosition, liquidityRemovals, launchSnipers, T } from './creator.js';
import { analyze } from './analyze.js';
import { ENGINE_VERSION } from './version.js';

/** Optional evidence may take this long; after that the scan goes on without it and the check stays unknown. */
const within = (ms, p) => { let t; return Promise.race([p, new Promise((res) => { t = setTimeout(res, ms, null); })]).finally(() => clearTimeout(t)); };

export class ScanError extends Error { constructor(code, message) { super(message); this.code = code; } }

/** Everything the project tells about itself, merged from all sources that carry it. */
function projectInfo(ds, gt, jup, gecko) {
  const any = [ds, gt, jup].filter(Boolean); if (!any.length && !gecko?.listed) return null;
  const uniq = (l) => [...new Map(l.filter((x) => x?.url).map((x) => [x.url.replace(/^https?:\/\/(www\.)?|\/+$/g, '').replace(/^twitter\.com/, 'x.com').toLowerCase(), x])).values()];
  const images = [...new Set([ds?.imageUrl, jup?.image, gt?.image, gecko?.image].filter(Boolean))];
  return { imageUrl: images[0] || null, images, websites: uniq(any.flatMap((x) => x.websites || [])), socials: uniq(any.flatMap((x) => x.socials || [])), description: gt?.description || gecko?.description || '' };
}

/** How much of the liquidity is out of reach of the creator. */
async function liquidityProtection({ rpc, pool, goplus, rug, creator, dex }) {
  if (rug) {
    const ms = rug.markets.filter((m) => m.lockedPct !== null && m.usd > 0); const t = ms.reduce((s, m) => s + m.usd, 0);
    return t > 0 ? { protectedPct: ms.reduce((s, m) => s + m.lockedPct * m.usd, 0) / t, source: 'RugCheck', creatorPct: 0 } : { protectedPct: null, reason: 'RugCheck has no lock data for these pools.' };
  }
  if (!pool) return null;
  // Classic pools issue an ERC-20 LP token: read burned share straight from the chain.
  if (pool.length === 42 && rpc) {
    const [r0, sup, dead, zero] = await rpc.batch(['0x0902f1ac', '0x18160ddd', '0x70a08231' + word('0x000000000000000000000000000000000000dead'), '0x70a08231' + word('0x0')].map((data) => ['eth_call', [{ to: pool, data }, 'latest']]));
    const big = (x) => { try { return x && x !== '0x' ? BigInt(x) : null; } catch { return null; } };
    const s = big(sup);
    if (r0 && r0 !== '0x' && s && s > 0n) {
      const share = (x) => Number(((big(x) || 0n) * 1_000_000n) / s) / 10_000;
      const burnedPct = share(dead) + share(zero);
      const lps = goplus?.lpHolders || [];
      // GoPlus aggregates several pools; only trust its lock list when this pool is the only classic one it saw.
      const locked = lps.filter((h) => !isDead(h.address) && (h.locked || /lock|uncx|unicrypt|pink/i.test(h.tag)));
      const lockedPct = locked.reduce((a, h) => a + h.pct, 0);
      const ends = locked.flatMap((h) => h.lockEnds); const creatorPct = lps.filter((h) => S.same(h.address, creator)).reduce((a, h) => a + h.pct, 0);
      return { protectedPct: Math.min(100, burnedPct + lockedPct), burnedPct, lockedPct, endsAt: burnedPct < 90 && ends.length ? Math.min(...ends) : null, creatorPct, source: 'On-chain LP token' + (locked.length ? ' + GoPlus' : '') };
    }
  }
  const lps = goplus?.lpHolders || [];
  if (lps.length) {
    const safe = lps.filter((h) => h.locked || isDead(h.address)); const ends = safe.flatMap((h) => h.lockEnds);
    const sum = safe.reduce((a, h) => a + h.pct, 0);
    const creatorPct = lps.filter((h) => S.same(h.address, creator)).reduce((a, h) => a + h.pct, 0);
    // Without a locked position, contract-held positions (launchpad lockers) are undecided rather than "unlocked".
    if (!sum && !creatorPct && lps.some((h) => h.contract && h.pct > 50)) return { protectedPct: null, reason: 'The position is held by a contract. It may be a launchpad locker, but that could not be proven.' };
    return { protectedPct: Math.min(100, sum), endsAt: ends.length ? Math.min(...ends) : null, creatorPct, source: 'GoPlus' };
  }
  return { protectedPct: null, reason: `Positions in ${dex || 'this pool type'} are individual and no source could list their owners.` };
}

async function fallbackHolders(rpc, net, chain, token, tip) {
  if (chain.blockscout) {
    const r = await net.json('Blockscout holders', `${chain.blockscout}/api/v2/tokens/${token}/holders`);
    if (r?.items?.length) return { ranked: true, list: r.items.map((h) => ({ address: h.address.hash, raw: h.value, contract: h.address.is_contract, tag: h.address.name || '', locked: false, lockEnds: [] })) };
  }
  // Last resort: recent recipients are real wallets, good enough to simulate sells with (not to rank holders).
  const logs = tip && await rpc.logs({ address: token, topics: [T.transfer] }, tip - 3000, tip, 800);
  return logs?.length ? { ranked: false, list: [...new Set(logs.slice(-200).map((l) => '0x' + (l.topics[2] || '').slice(-40)))].slice(-12).map((address) => ({ address })) } : null;
}

/** Fallback for trade data: token transfers in and out of the pool, read from the chain. Times are estimated from block numbers. */
export async function chainTrades(rpc, token, sink, tip, price) {
  if (!sink || !tip || !price) return null;
  const pad = '0x' + word(sink); const dec = await rpc.call(token, '0x313ce567'); const decimals = dec && dec !== '0x' ? Number(BigInt(dec)) : null;
  if (decimals === null || decimals > 36) return null;
  const read = async (span) => { const [b, s] = await Promise.all([rpc.logs({ address: token, topics: [T.transfer, pad] }, tip - span, tip, 800), rpc.logs({ address: token, topics: [T.transfer, null, pad] }, tip - span, tip, 800)]); return b && s ? [...b.map((l) => [l, 'buy']), ...s.map((l) => [l, 'sell'])] : null; };
  let logs = await read(2000); if (logs && logs.length < 60) logs = (await read(9000)) || logs;
  if (!logs?.length) return null;
  const old = await rpc.get('eth_getBlockByNumber', ['0x' + (tip - 2000).toString(16), false], { accept: Boolean }); const now = Date.now();
  if (!old) return null;
  const perBlock = (now - parseInt(old.timestamp, 16) * 1000) / 2000;
  const list = logs.filter(([l]) => l.data && l.data !== '0x').map(([l, kind]) => { const block = parseInt(l.blockNumber, 16); return { t: Math.round(now - (tip - block) * perBlock), kind, usd: (Number(BigInt(l.data)) / 10 ** decimals) * price, wallet: '0x' + l.topics[kind === 'buy' ? 2 : 1].slice(-40), tx: l.transactionHash, block, i: parseInt(l.logIndex, 16) }; })
    .sort((a, b) => a.block - b.block || a.i - b.i).slice(-150);
  // Tokens often pass through a router. The trader is the wallet that signed the transaction; without it the wallet stays unknown.
  const hashes = [...new Set(list.map((t) => t.tx))]; const txs = await rpc.batch(hashes.map((x) => ['eth_getTransactionByHash', [x]]));
  const signer = new Map(hashes.map((x, i) => [x, txs?.[i]?.from?.toLowerCase() || null]));
  return list.map((t) => ({ ...t, wallet: signer.get(t.tx) }));
}

/** Distinct wallets that received tokens from the pool, newest first. */
async function recentBuyers(rpc, token, sink, tip, createdAt) {
  const span = createdAt && Date.now() - createdAt < 2 * 864e5 ? 40_000 : 9_000;
  for (const s of [3000, span]) {
    const logs = await rpc.logs({ address: token, topics: [T.transfer, '0x' + word(sink)] }, tip - s, tip, 800);
    const to = [...new Set((logs || []).reverse().map((l) => '0x' + (l.topics[2] || '').slice(-40)))];
    if (to.length >= 4 || s === span) return to.slice(0, 20);
  }
  return [];
}

/**
 * @param {string} input token address (or any text containing one)
 * @param {{chain?:string, fetch?:Function, onProgress?:Function, registryUrls?:string[], light?:boolean}} opt
 */
export async function scan(input, opt = {}) {
  const address = parseAddress(input);
  if (!address) throw new ScanError('address', 'That does not look like a token address.');
  const t0 = Date.now(); const net = new Net({ fetch: opt.fetch }); const step = (s) => opt.onProgress?.(s);

  step('Finding trading pools');
  const pairs = await S.findPairs(net, CHAINS, address, opt.chain);
  if (pairs === null) throw new ScanError('sources', 'Market data sources are not answering right now. Please try again in a minute.');
  if (!pairs.length) throw new ScanError('notfound', 'No trading pool was found for this address. Check that the address is right and that the token is traded.');
  const liqBy = {}; for (const p of pairs) liqBy[p.chain] = (liqBy[p.chain] || 0) + (p.liquidity || 0);
  const key = opt.chain && liqBy[opt.chain] !== undefined ? opt.chain : Object.keys(liqBy).sort((a, b) => liqBy[b] - liqBy[a])[0];
  const chain = getChain(key); const evm = chain.family === 'evm'; const solana = chain.family === 'solana';
  const pools = pairs.filter((p) => p.chain === key).sort((a, b) => (b.liquidity || 0) - (a.liquidity || 0));
  const main = pools[0]; const token = evm ? address.toLowerCase() : address; const rpc = new Rpc(net, chain);
  const firstPool = Math.min(...pools.map((p) => p.createdAt || Infinity));
  const oldest = pools.find((p) => p.createdAt === firstPool) || main;

  step('Asking security sources');
  const registryP = S.flagRegistry(net, opt.registryUrls);
  const full = !opt.light;
  const [goplus, honeypot, source, contract, rug, sol, gecko, gtTrades, firstStats, same, rugpull, jupiter, jup, info, locks, defi, solscan, bird] = await Promise.all([
    solana ? null : S.goplusEvm(net, chain, token),
    evm ? S.honeypotIs(net, chain, token) : null,
    evm ? S.sourcify(net, chain, token) : null,
    evm ? inspectContract(rpc, token) : null,
    solana ? S.rugcheck(net, token) : null,
    solana ? S.goplusSolana(net, token) : null,
    full && chain.coingecko ? S.coingecko(net, chain, token) : null,
    full ? S.gtTrades(net, chain, main.address) : null,
    full ? S.gtPoolStats(net, chain, key, main.address) : null,
    full && main.base.symbol ? S.dexSearch(net, main.base.symbol) : null,
    evm ? S.goplusRugpull(net, chain, token) : null,
    solana && full ? S.jupiterPrice(net, token) : null,
    solana && full ? S.jupiterToken(net, token) : null,
    full ? S.gtInfo(net, chain, token) : null,
    full ? S.goplusLocks(net, chain, token, main.address) : null,
    evm && full ? S.deFi(net, chain, token) : null,
    solana && full ? S.solscanHolders(net, token) : null,
    solana && full ? S.birdeye(net, token) : null,
  ]);
  // GeckoTerminal allows few calls per minute. Ask once more while the creator is traced: these two answers carry the bot checks.
  const again = full && (!firstStats || !gtTrades) ? sleep(4000).then(() => Promise.all([firstStats || S.gtPoolStats(net, chain, key, main.address, false), gtTrades || S.gtTrades(net, chain, main.address, false)])) : null;
  const mint = solana && (!rug || rug.mintAuthority === undefined) ? await S.solanaMint(net, rpc, token) : null;

  step('Tracing the creator');
  const launcher = evm ? await findLauncher({ net, rpc, chain, token, goplus, source, pairCreatedAt: Number.isFinite(firstPool) ? firstPool : null }) : ((x) => (x ? { address: x[0], confidence: 'high', direct: true, factory: null, method: x[1] } : null))([[rug?.creator, 'RugCheck'], [sol?.creators[0]?.address, 'GoPlus'], [jup?.dev, 'Jupiter'], [solana ? null : goplus?.creator, 'GoPlus']].find((x) => x[0]));
  const registry = await registryP;
  const supplyHex = evm ? await rpc.call(token, '0x18160ddd') : null; const supply = supplyHex && supplyHex !== '0x' ? BigInt(supplyHex) : null;
  const manager = main.address.length === 66 ? (goplus?.poolManagers[0] || null) : null;
  const sinks = [...pools.map((p) => p.address), ...(goplus?.poolManagers || []), ...(chain.v4 || [])];

  step('Simulating sells with real holders');
  let holders = goplus?.holders?.length ? goplus.holders : rug?.holders?.length ? rug.holders : sol?.holders || [];
  // v4: a short list is completed from Solscan, with shares computed from the supply.
  if (solscan && holders.length < 10) { const all = rug?.supply || mint?.supply; holders = [...holders, ...solscan.filter((h) => all && !holders.some((x) => x.address === h.address)).map((h) => ({ address: h.address, pct: (h.amount / all) * 100, tag: '', contract: null, locked: false, lockEnds: [] }))].slice(0, 20); }
  let candidates = holders; const tip = evm ? await rpc.blockNumber() : null;
  if (evm && holders.length < 3) {
    const fb = await fallbackHolders(rpc, net, chain, token, tip);
    if (fb) { candidates = [...holders, ...fb.list]; if (fb.ranked && supply && !holders.length) holders = fb.list.map((h) => ({ ...h, pct: Number(BigInt(h.raw) * 1_000_000n / supply) / 10_000 })); }
  }
  const insiders = [launcher?.address, launcher?.factory, goplus?.creator, goplus?.owner, contract?.owner, token, ...sinks];
  // Wallets that bought from the pool are the only honest test group: scam tokens are often airdropped to famous wallets that the contract then lets through.
  const sink0 = (main.address.length === 42 ? main.address : goplus?.poolManagers[0] || chain.v4?.[0] || '').toLowerCase();
  let trades = gtTrades?.length || !evm || opt.light ? gtTrades : await within(12_000, chainTrades(rpc, token, sink0, tip, main.price));
  const buyers = evm && tip && sink0 ? (await within(8000, recentBuyers(rpc, token, sink0, tip, main.createdAt))) || [] : [];
  const plain = candidates.filter((h) => /^0x/.test(h.address) && h.contract !== true && !h.locked && !isDead(h.address) && !insiders.some((x) => S.same(x, h.address))).map((h) => h.address.toLowerCase());
  const isInsider = (a) => isDead(a) || insiders.some((x) => S.same(x, a));
  const group = [...new Set([...buyers.filter((a) => !isInsider(a)), ...plain])].slice(0, 30);
  const simulate = async () => {
    if (!evm || !group.length) return null;
    // Contracts among unlabelled candidates are skipped: they are often routers or lockers.
    const codes = await rpc.batch(group.map((a) => ['eth_getCode', [a, 'latest']]));
    const wallets = group.filter((a, i) => codes[i] === '0x');
    for (const sink of main.address.length === 42 ? [main.address.toLowerCase()] : [manager, ...(chain.v4 || [])].filter(Boolean)) { const r = wallets.length && await simulateTrading(rpc, token, sink.toLowerCase(), wallets); if (r) return { ...r, buyers: r.sells.filter((s) => buyers.includes(s.wallet)).length }; }
    return null;
  };
  const recent = launcher?.block && tip ? tip - launcher.block : null;
  const poolSender = oldest.address.length === 42 ? oldest.address.toLowerCase() : (manager || chain.v4?.[0] || '').toLowerCase();
  const [sim, creator, position, removals, snipers] = await Promise.all([
    simulate(),
    profileCreator({ net, rpc, chain, key, token, launcher, registry, rug, jup, full }),
    evm ? creatorPosition(rpc, token, launcher, supply) : null,
    // Removal history is only read for young tokens, where the launcher normally still owns the pool.
    evm && recent && Date.now() - firstPool < 14 * 86_400_000 ? within(15_000, liquidityRemovals(rpc, chain, main.address, launcher.address, launcher.block, tip)) : null,
    evm && launcher?.block && poolSender && Math.abs((await rpc.blockAt(Math.floor(firstPool / 1000)).catch(() => 0)) - launcher.block) < 5 ? within(10_000, launchSnipers(rpc, token, poolSender, launcher.block, supply, launcher.address)) : null,
  ]);
  const lp = await liquidityProtection({ rpc: evm ? rpc : null, pool: main.address, goplus, rug, creator: launcher?.address, dex: `${main.dex}${main.labels[0] ? ' ' + main.labels[0] : ''}` });

  step('Scoring');
  let poolStats = firstStats; let estimated = !!trades && trades !== gtTrades;
  if (again) { const [p, t] = await again; poolStats = p; if (t?.length) { trades = t; estimated = false; } }
  const copycats = (same || []).filter((p) => !S.same(p.base?.address, token) && (p.liquidity || 0) > 1000 && (p.base?.symbol || '').toLowerCase() === (main.base.symbol || '').toLowerCase()).filter((p, i, a) => a.findIndex((x) => S.same(x.base.address, p.base.address)) === i).sort((a, b) => b.liquidity - a.liquidity).slice(0, 10);
  const market = { ...main, createdAt: Number.isFinite(firstPool) ? firstPool : null, totalLiquidity: pools.some((p) => p.liquidity !== null) ? pools.reduce((s, p) => s + (p.liquidity || 0), 0) : null, poolCount: pools.length, info: projectInfo(main.info || pools.find((p) => p.info)?.info, info, jup, gecko), dexes: Object.entries(pools.reduce((m, p) => { m[p.dex || 'unknown'] = (m[p.dex || 'unknown'] || 0) + (p.liquidity || 0); return m; }, {})).map(([dex, usd]) => ({ dex, usd })).sort((a, b) => b.usd - a.usd) };
  const badFingerprint = contract?.fingerprint ? registry?.fingerprints?.[contract.fingerprint] || null : null;
  const altPrice = jupiter || jup?.price ? { source: 'Jupiter', price: jupiter || jup.price } : poolStats?.price && main.source !== 'GeckoTerminal' ? { source: 'GeckoTerminal', price: poolStats.price } : null;
  const volume24 = pools.reduce((s, p) => s + (Number(p.volume.h24) || 0), 0);
  const facts = { tradesEstimated: estimated, poolStats, altPrice, rugpull, volume24, jup, gtInfo: info, locks, defi, birdeye: bird, family: solana ? 'solana' : 'evm', now: Date.now(), market, goplus, honeypot, sim, source, contract, rug, sol, mint, creator, launcher, position, removals, snipers, trades, gecko, lp, holders, pools: sinks, copycats, badFingerprint };
  const result = analyze(facts);
  if (chain.rpc.length && evm) net.note('RPC', rpc.answered.size > 0, 0, rpc.answered.size ? [...rpc.answered].join(', ') : 'no endpoint answered');
  return {
    engine: ENGINE_VERSION, scannedAt: t0, ms: Date.now() - t0, address: evm ? address : token, chain: key, chainName: chain.name,
    token: { name: main.base.name, symbol: main.base.symbol, image: market.info?.imageUrl || null, images: market.info?.images || [], description: market.info?.description || '', decimals: goplus?.decimals ?? rug?.decimals ?? jup?.decimals ?? info?.decimals ?? mint?.decimals ?? null, quote: main.quote?.symbol || '', circulating: jup?.circulating ?? (main.mcap && main.price ? main.mcap / main.price : null), price: main.price, mcap: main.mcap, fdv: main.fdv, volume24, volume: { ...main.volume, ...poolStats?.volume }, change: { ...main.change, ...poolStats?.change }, txns: main.txns, createdAt: market.createdAt, websites: market.info?.websites || [], socials: market.info?.socials || [] },
    supply: { total: goplus?.supply ?? (rug?.supply && rug.decimals !== null ? rug.supply / 10 ** rug.decimals : mint?.supply && mint.decimals !== null ? mint.supply / 10 ** mint.decimals : jup?.supply ?? null), burnedPct: result.stats.burned },
    lpHolders: (goplus?.lpHolders || []).slice(0, 10), markets: rug?.markets || null,
    ...result, pools, dexes: market.dexes, locks, launcher, creator, lp, contract, sim, snipers, removals, copycats, trades: trades ? trades.slice(-60).reverse() : null, tradeSource: !trades ? null : estimated ? 'the blockchain' : 'GeckoTerminal', registryAt: registry?.generatedAt || null, sources: net.log,
  };
}
export { CHAINS, getChain, ENGINE_VERSION };
