/**
 * Adapters for free, keyless data sources. Every adapter returns normalised data or null.
 * null always means "we do not know" - callers must never read it as "safe".
 */
import { isDead } from './chains.js';

const GP = 'https://api.gopluslabs.io/api/v1';
const GT = 'https://api.geckoterminal.com/api/v2';
const DS = 'https://api.dexscreener.com';

/** GoPlus mixes "1"/1/true and omits fields it could not evaluate. true / false / null(unknown). */
export const flag = (v) => (v === undefined || v === null || v === '' ? null : v === true || String(v) === '1');
export const num = (v) => { if (v === undefined || v === null || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
/** Taxes arrive as fractions ("0.05"). Empty string means GoPlus could not determine it. */
const pct = (v) => { const n = num(v); return n === null ? null : n * 100; };

export const same = (a, b) => !!a && !!b && (/^0x/i.test(a) ? a.toLowerCase() === b.toLowerCase() : a === b);

/* ------------------------------------------------------------------ market */

const fromDex = (p) => ({
  chain: p.chainId, dex: p.dexId, labels: p.labels || [], address: p.pairAddress, url: p.url,
  base: p.baseToken, quote: p.quoteToken, price: num(p.priceUsd), liquidity: num(p.liquidity?.usd),
  volume: p.volume || {}, txns: p.txns || {}, change: p.priceChange || {}, fdv: num(p.fdv), mcap: num(p.marketCap),
  createdAt: num(p.pairCreatedAt), info: p.info || null, source: 'DexScreener',
});

export async function dexPairs(net, address) {
  const r = await net.json('DexScreener', `${DS}/latest/dex/tokens/${address}`);
  return r ? (r.pairs || []).map(fromDex) : null;
}
export async function dexTokens(net, chain, addresses) {
  const r = await net.json('DexScreener', `${DS}/tokens/v1/${chain}/${addresses.slice(0, 30).join(',')}`);
  return Array.isArray(r) ? r.map(fromDex) : null;
}
export async function dexSearch(net, q) {
  const r = await net.json('DexScreener search', `${DS}/latest/dex/search?q=${encodeURIComponent(q)}`);
  return r ? (r.pairs || []).map(fromDex) : null;
}

const gtPool = (p, chain) => {
  const a = p.attributes; const id = p.relationships?.base_token?.data?.id || ''; const qid = p.relationships?.quote_token?.data?.id || '';
  const [bs, qs] = String(a.name || '').replace(/ [\d.]+%$/, '').split(' / ');
  return {
    chain, dex: p.relationships?.dex?.data?.id || '', labels: [], address: a.address, url: null,
    base: { address: id.slice(id.lastIndexOf('_') + 1), symbol: bs, name: bs }, quote: { address: qid.slice(qid.lastIndexOf('_') + 1), symbol: qs },
    price: num(a.base_token_price_usd), liquidity: num(a.reserve_in_usd), volume: a.volume_usd || {}, txns: a.transactions || {},
    change: a.price_change_percentage || {}, fdv: num(a.fdv_usd), mcap: num(a.market_cap_usd),
    createdAt: a.pool_created_at ? Date.parse(a.pool_created_at) : null, info: null, source: 'GeckoTerminal',
  };
};
export async function gtTokenPools(net, chain, key, address) {
  const r = await net.json('GeckoTerminal', `${GT}/networks/${chain.gecko}/tokens/${address}/pools`);
  if (!r) return null;
  return (r.data || []).map((p) => gtPool(p, key)).filter((p) => same(p.base.address, address));
}
/** Trade data drives the bot checks, so it gets a second route: when GeckoTerminal refuses a direct call, a public proxy is tried, as in v4. */
async function gtOrProxy(net, name, path, proxy = true) {
  const r = await net.json(name, GT + path, { retries: 0 }); if (r || !proxy) return r;
  return net.json(`${name} (proxy)`, `https://api.allorigins.win/raw?url=${encodeURIComponent(GT + path)}`, { retries: 0, timeout: 3500 });
}
export async function gtPoolStats(net, chain, key, pool, proxy) {
  const r = await gtOrProxy(net, 'GeckoTerminal', `/networks/${chain.gecko}/pools/${pool}`, proxy);
  return r?.data ? gtPool(r.data, key) : null;
}
export async function gtNewPools(net, chain, key, page = 1) {
  const r = await net.json('GeckoTerminal', `${GT}/networks/${chain.gecko}/new_pools?page=${page}`);
  return r ? (r.data || []).map((p) => gtPool(p, key)) : null;
}
export async function gtTrades(net, chain, pool, proxy) {
  const r = await gtOrProxy(net, 'GeckoTerminal trades', `/networks/${chain.gecko}/pools/${pool}/trades`, proxy);
  if (!Array.isArray(r?.data)) return null;
  return (r.data || []).map(({ attributes: a }) => ({ t: Date.parse(a.block_timestamp), kind: a.kind, usd: num(a.volume_in_usd) || 0, wallet: a.tx_from_address || null, tx: a.tx_hash, block: a.block_number }))
    .filter((x) => x.t).sort((a, b) => a.t - b.t);
}

/** Token page data: description, links, holder count and distribution. */
export async function gtInfo(net, chain, address) {
  const a = (await net.json('GeckoTerminal info', `${GT}/networks/${chain.gecko}/tokens/${address}/info`, { retries: 0 }))?.data?.attributes;
  if (!a) return null;
  const link = (type, v) => (v ? [{ type, url: /^https?:/.test(v) ? v : type === 'twitter' ? `https://x.com/${v}` : `https://t.me/${v}` }] : []);
  return { image: /^https?:/.test(a.image_url || '') ? a.image_url : null, description: String(a.description || '').slice(0, 1200), websites: (a.websites || []).filter(Boolean).map((url) => ({ url })), socials: [...link('twitter', a.twitter_handle), ...link('telegram', a.telegram_handle), ...(a.discord_url ? [{ type: 'discord', url: a.discord_url }] : [])], holderCount: num(a.holders?.count), top10: num(a.holders?.distribution_percentage?.top_10), trust: num(a.gt_score), decimals: num(a.decimals) };
}

/** Chain + pools for an address: DexScreener first, GeckoTerminal as the fallback. */
export async function findPairs(net, chains, address, hint) {
  const ds = await dexPairs(net, address);
  const mine = (ds || []).filter((p) => same(p.base?.address, address)); const known = mine.filter((p) => chains[p.chain]);
  if (known.length && hint && chains[hint] && !known.some((p) => p.chain === hint)) { const r = await gtTokenPools(net, chains[hint], hint, address); if (r?.length) return r; } // same address on several chains
  if (known.length) return known;
  if (mine.length) return mine; // a chain outside the registry
  const evm = /^0x[0-9a-f]{40}$/i.test(address); if (!evm && !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) return ds === null ? null : [];
  // One call per chain: the main chains only, unless the caller named another.
  const order = Object.keys(chains).filter((k) => (chains[k].family === 'evm') === evm && (!chains[k].extra || k === hint)).sort((a, b) => (b === hint) - (a === hint));
  for (const k of hint ? order.slice(0, 1) : order) { const r = await gtTokenPools(net, chains[k], k, address); if (r?.length) return r; }
  return ds === null ? null : [];
}

/* ---------------------------------------------------------------- security */

export async function goplusEvm(net, chain, address) {
  if (!chain.goplus) return null;
  const r = await net.json('GoPlus', `${GP}/token_security/${chain.goplus}?contract_addresses=${address}`);
  const t = r?.result && Object.values(r.result)[0];
  if (!t || Object.keys(t).length < 4) return null;
  const holder = (h) => ({ address: h.address, pct: (num(h.percent) || 0) * 100, balance: h.balance, tag: h.tag || '', contract: flag(h.is_contract), locked: flag(h.is_locked) === true, lockEnds: (h.locked_detail || []).map((d) => Date.parse(d.end_time)).filter(Boolean), nft: h.NFT_list || null });
  return {
    openSource: flag(t.is_open_source), proxy: flag(t.is_proxy), mintable: flag(t.is_mintable), hiddenOwner: flag(t.hidden_owner), takeBack: flag(t.can_take_back_ownership),
    changeBalance: flag(t.owner_change_balance), pausable: flag(t.transfer_pausable), blacklist: flag(t.is_blacklisted), cooldown: flag(t.trading_cooldown),
    selfdestruct: flag(t.selfdestruct), externalCall: flag(t.external_call), personalTax: flag(t.personal_slippage_modifiable), taxModifiable: flag(t.slippage_modifiable),
    honeypot: flag(t.is_honeypot), cannotBuy: flag(t.cannot_buy), cannotSellAll: flag(t.cannot_sell_all), buyTax: pct(t.buy_tax), sellTax: pct(t.sell_tax),
    trusted: flag(t.trust_list), airdropScam: flag(t.is_airdrop_scam), fakeToken: flag(t.fake_token?.value), antiWhale: flag(t.is_anti_whale), antiWhaleModifiable: flag(t.anti_whale_modifiable), transferTax: pct(t.transfer_tax), sameCreatorHoneypot: flag(t.honeypot_with_same_creator),
    owner: t.owner_address ?? null, creator: t.creator_address || null, creatorPct: num(t.creator_percent) === null ? null : num(t.creator_percent) * 100,
    holderCount: num(t.holder_count), holders: (t.holders || []).map(holder), lpHolders: (t.lp_holders || []).map(holder), supply: num(t.total_supply),
    poolManagers: [...new Set((t.dex || []).map((d) => d.pool_manager).filter(Boolean))], cex: t.is_in_cex?.cex_list || [], note: t.note || t.other_potential_risks || '',
  };
}

/** Second GoPlus service: withdrawal and approval tricks. It answers -1 when it could not tell. */
export async function goplusRugpull(net, chain, address) {
  if (!chain.goplus) return null;
  const t = (await net.json('GoPlus rug-pull', `${GP}/rugpull_detecting/${chain.goplus}?contract_addresses=${address}`, { retries: 0 }))?.result;
  if (!t) return null;
  const f = (v) => (String(v) === '-1' ? null : flag(v));
  return { honeypot: f(t.is_honeypot), blacklisted: f(t.is_blacklisted), approvalAbuse: f(t.approval_abuse), withdrawMissing: f(t.withdraw_missing), privilegeWithdraw: f(t.privilege_withdraw) };
}

export async function goplusSolana(net, address) {
  const r = await net.json('GoPlus', `${GP}/solana/token_security?contract_addresses=${address}`);
  const t = r?.result && Object.values(r.result)[0];
  if (!t) return null;
  const st = (o) => flag(o?.status);
  return {
    mintable: st(t.mintable), freezable: st(t.freezable), closable: st(t.closable), balanceMutable: st(t.balance_mutable_authority), metadataMutable: st(t.metadata_mutable),
    nonTransferable: flag(t.non_transferable), transferHook: Array.isArray(t.transfer_hook) ? t.transfer_hook.length > 0 : null,
    transferFee: t.transfer_fee && Object.keys(t.transfer_fee).length ? num(t.transfer_fee.current_fee_rate?.fee_rate) : 0,
    trusted: flag(t.trusted_token), holderCount: num(t.holder_count), creators: (t.creators || []).map((c) => ({ address: c.address, malicious: flag(c.malicious_address) })),
    holders: (t.holders || []).map((h) => ({ address: h.account || h.token_account, pct: (num(h.percent) || 0) * 100, tag: h.tag || '', contract: null, locked: flag(h.is_locked) === true, lockEnds: [] })),
  };
}

const BAD_ADDRESS = { phishing_activities: 'phishing', honeypot_related_address: 'honeypot creation', blackmail_activities: 'blackmail', stealing_attack: 'theft', fake_kyc: 'fake KYC', malicious_mining_activities: 'malicious mining', darkweb_transactions: 'dark-web transactions', cybercrime: 'cybercrime', money_laundering: 'money laundering', financial_crime: 'financial crime', fake_token: 'fake tokens', sanctioned: 'sanctions', mixer: 'mixer use' };
export async function goplusAddress(net, chain, address) {
  const r = await net.json('GoPlus address', `${GP}/address_security/${address}${chain.goplus ? `?chain_id=${chain.goplus}` : ''}`);
  return r?.result ? Object.entries(BAD_ADDRESS).filter(([k]) => flag(r.result[k])).map(([, v]) => v) : null;
}

export async function honeypotIs(net, chain, address) {
  if (!chain.honeypot) return null;
  const r = await net.json('Honeypot.is', `https://api.honeypot.is/v2/IsHoneypot?address=${address}&chainID=${chain.honeypot}`);
  if (!r?.honeypotResult) return null;
  return { honeypot: !!r.honeypotResult.isHoneypot, reason: r.honeypotResult.honeypotReason || '', simulated: !!r.simulationSuccess, buyTax: num(r.simulationResult?.buyTax), sellTax: num(r.simulationResult?.sellTax), transferTax: num(r.simulationResult?.transferTax), flags: (r.summary?.flags || []).map((x) => ({ flag: String(x.flag || ''), description: String(x.description || ''), severity: String(x.severity || '') })), openSource: r.contractCode?.openSource ?? null, proxy: r.contractCode?.hasProxyCalls ?? null, failedHolders: num(r.holderAnalysis?.failed), testedHolders: num(r.holderAnalysis?.holders) };
}

/** Sourcify: open, decentralised source verification. Also knows the deployer for many contracts. */
export async function sourcify(net, chain, address) {
  const r = await net.json('Sourcify', `https://sourcify.dev/server/v2/contract/${chain.id}/${address}?fields=deployment,compilation,proxyResolution`, { notFound: {} });
  if (!r) return null;
  return { match: r.match || r.runtimeMatch || null, name: r.compilation?.name || null, deployer: r.deployment?.deployer || null, tx: r.deployment?.transactionHash || null };
}

export async function rugcheck(net, address) {
  const r = await net.json('RugCheck', `https://api.rugcheck.xyz/v1/tokens/${address}/report`, { timeout: 15_000 });
  if (!r?.mint) return null;
  const known = r.knownAccounts || {};
  const markets = (r.markets || []).map((m) => ({ type: m.marketType, address: m.pubkey, lockedPct: num(m.lp?.lpLockedPct), usd: (num(m.lp?.baseUSD) || 0) + (num(m.lp?.quoteUSD) || 0) }));
  return {
    creator: r.creator || null, creatorBalance: num(r.creatorBalance), creatorTokens: (r.creatorTokens || []).map((t) => ({ address: t.mint, createdAt: Date.parse(t.createdAt) || null, mcap: num(t.marketCap) })),
    creatorTokensKnown: Array.isArray(r.creatorTokens), platform: r.launchpad?.name || r.deployPlatform || null, rugged: r.rugged === true,
    mintAuthority: r.token ? r.token.mintAuthority || null : undefined, freezeAuthority: r.token ? r.token.freezeAuthority || null : undefined, supply: num(r.token?.supply), decimals: num(r.token?.decimals),
    mutable: r.tokenMeta?.mutable ?? null, transferFee: num(r.transferFee?.pct), risks: (r.risks || []).map((x) => ({ name: x.name, level: x.level, detail: x.description, value: x.value })),
    insiders: num(r.graphInsidersDetected) || 0, networks: (r.insiderNetworks || []).map((n) => ({ size: num(n.size), type: n.type, amount: num(n.tokenAmount) })),
    holderCount: num(r.totalHolders), detectedAt: Date.parse(r.detectedAt) || null, verified: r.verification?.jup_verified === true || r.verification?.jup_strict === true, markets,
    holders: (r.topHolders || []).map((h) => { const k = known[h.owner] || known[h.address]; return { address: h.owner || h.address, pct: num(h.pct) || 0, insider: !!h.insider, tag: k?.name || '', kind: k?.type || '', contract: null, locked: k?.type === 'LOCKER', lockEnds: [] }; }),
  };
}

export async function jupiterPrice(net, address) {
  const r = await net.json('Jupiter', `https://lite-api.jup.ag/price/v3?ids=${address}`);
  return num(r?.[address]?.usdPrice);
}
/** Jupiter token data: holders, organic (non-bot) volume and the developer's earlier mints. Took over what Birdeye and Solscan gave v4. */
export async function jupiterToken(net, address) {
  const r = await net.json('Jupiter token', `https://lite-api.jup.ag/tokens/v2/search?query=${address}`); const t = Array.isArray(r) ? r.find((x) => x.id === address) : null;
  if (!t) return null;
  const d = t.stats24h || {}; const vol = (num(d.buyVolume) || 0) + (num(d.sellVolume) || 0); const trades = (num(d.numBuys) || 0) + (num(d.numSells) || 0);
  return {
    price: num(t.usdPrice), holderCount: num(t.holderCount), topPct: num(t.audit?.topHoldersPercentage), devPct: num(t.audit?.devBalancePercentage), devMints: num(t.audit?.devMints), dev: t.dev || null,
    mintable: t.audit?.mintAuthorityDisabled === undefined ? null : !t.audit.mintAuthorityDisabled, freezable: t.audit?.freezeAuthorityDisabled === undefined ? null : !t.audit.freezeAuthorityDisabled,
    organicScore: num(t.organicScore) ?? 0, organicLabel: t.organicScoreLabel || null, organicShare: vol > 0 ? ((num(d.buyOrganicVolume) || 0) + (num(d.sellOrganicVolume) || 0)) / vol : null, trades24: trades || null, traders24: num(d.numTraders), verified: t.isVerified === true,
    image: t.icon || null, supply: num(t.totalSupply), circulating: num(t.circSupply), decimals: num(t.decimals), websites: t.website ? [{ url: t.website }] : [], socials: [...(t.twitter ? [{ type: 'twitter', url: t.twitter }] : []), ...(t.telegram ? [{ type: 'telegram', url: t.telegram }] : [])],
  };
}
export async function coingecko(net, chain, address) {
  const r = await net.json('CoinGecko', `https://api.coingecko.com/api/v3/coins/${chain.coingecko}/contract/${address}`, { retries: 0, notFound: { listed: false } });
  if (r?.listed === false) return r;
  return r?.id ? { listed: true, id: r.id, name: r.name, rank: num(r.market_cap_rank), genesis: r.genesis_date || null, sentiment: num(r.sentiment_votes_up_percentage), description: String(r.description?.en || '').slice(0, 1200), image: r.image?.small || null } : null;
}

/** Solana fallback when both RugCheck and GoPlus are unavailable: read the mint account itself. */
export async function solanaMint(net, rpc, address) {
  const v = (await rpc.get('getAccountInfo', [address, { encoding: 'jsonParsed' }]))?.value;
  const i = v?.data?.parsed?.info;
  return i ? { mintAuthority: i.mintAuthority || null, freezeAuthority: i.freezeAuthority || null, supply: num(i.supply), decimals: num(i.decimals), extensions: (i.extensions || []).map((e) => e.extension) } : null;
}

/* ------------------------------------------------ lockers and the older v4 sources */

const when = (o, ...keys) => { for (const k of keys) { const n = num(o?.[k]); if (n > 0) return n < 1e12 ? n * 1000 : n; const d = Date.parse(o?.[k]); if (d) return d; } return null; };
const lockRow = (kind) => (x) => ({ kind, name: String(x.lockerName || x.locker_name || x.tag || x.lockContractName || 'a locker'), owner: x.owner || x.lockOwner || null, endsAt: when(x, 'endTime', 'end_time', 'unlockTime', 'lockEndTime', 'unlock_time') });
/** GoPlus locker. v4 asked with parameter names the service rejects, so it never answered; these are the accepted ones. */
export async function goplusLocks(net, chain, token, pool) {
  if (!chain.goplus || chain.family !== 'evm') return null;
  const L = 'https://api.gopluslabs.io/open/api/v1/locks'; const page = 'pageNum=1&pageSize=10';
  const ask = async (name, path, kind) => { const r = await net.json(name, `${L}/${path}&${page}`, { retries: 0 }); return r?.code === 1 && Array.isArray(r.result?.list) ? r.result.list.map(lockRow(kind)) : null; };
  const v2 = pool?.length === 42;
  const all = await Promise.all([ask('GoPlus locker', `token?chainId=${chain.goplus}&tokenAddress=${token}`, 'token'), v2 ? ask('GoPlus locker', `token?chainId=${chain.goplus}&tokenAddress=${pool}`, 'lp') : null, v2 ? ask('GoPlus V3 locker', `lpv3?chainId=${chain.goplus}&poolAddress=${pool}`, 'lp') : null]);
  return all.every((x) => x === null) ? null : all.flat().filter(Boolean);
}

/**
 * De.Fi, Solscan and Birdeye, called exactly as v4 called them. In December 2026 the first two answered 404 and Birdeye 401 without a key.
 * They stay connected: if one opens up again its data is used at once. After a refusal a source is left alone for six hours.
 */
const asleep = new Map(); const REST = 6 * 3_600_000;
async function legacy(net, name, url, headers) {
  if ((asleep.get(name) || 0) > Date.now()) { net.note(name, false, 0, 'closed for keyless use'); return null; }
  const r = await net.json(name, url, { headers, retries: 0, timeout: 5000 });
  if (!r) asleep.set(name, Date.now() + REST);
  return r;
}
export async function deFi(net, chain, address) {
  const r = chain.id && await legacy(net, 'De.Fi', `https://public-api.de.fi/v1/shields/${chain.id}/${address}`); if (!r || typeof r !== 'object') return null;
  const list = r.issues || r.detectedIssues || []; const score = num(r.score ?? r.overallScore); if (!Array.isArray(list) || (!list.length && score === null)) return null;
  const pick = (f) => list.filter(f).map((x) => String(x.title || x.name || x.description || 'Unnamed issue'));
  return { score, critical: pick((x) => ['critical', 'high'].includes(x.severity) || x.impact === 'critical'), warnings: pick((x) => ['medium', 'warning'].includes(x.severity)) };
}
export async function solscanHolders(net, address) {
  const r = await legacy(net, 'Solscan', `https://public-api.solscan.io/token/holders?tokenAddress=${address}&limit=20&offset=0`);
  return Array.isArray(r?.data) && r.data.length ? r.data.map((h) => ({ address: h.owner || h.address, amount: num(h.amount), decimals: num(h.decimals) || 0 })).filter((h) => h.address && h.amount !== null) : null;
}
export async function birdeye(net, address) {
  const r = await legacy(net, 'Birdeye', `https://public-api.birdeye.so/defi/token_overview?address=${address}`, { 'X-Chain': 'solana' });
  return r?.data ? { holderCount: num(r.data.holder ?? r.data.holderCount ?? r.data.uniqueWallet) } : null;
}

/* ------------------------------------------------------------- flag registry */

export const FLAG_URLS = [
  'https://raw.githubusercontent.com/Finland93/ChainLens/data/flags.json',
  'https://cdn.jsdelivr.net/gh/Finland93/ChainLens@data/flags.json',
];
let registryCache = null;
export async function flagRegistry(net, urls = FLAG_URLS) {
  if (registryCache && Date.now() - registryCache.at < 300_000) return registryCache.data;
  const data = await net.firstOf(urls.map((u) => async () => { const r = await net.json('ChainLens flags', u, { retries: 0 }); return r?.wallets ? r : null; }));
  if (data) registryCache = { at: Date.now(), data };
  return data;
}
export const walletKey = (chain, a) => `${chain}:${/^0x/i.test(a) ? a.toLowerCase() : a}`;
export { isDead };
