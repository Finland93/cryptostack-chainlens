/**
 * Pure analysis: normalised facts in, checks + score + verdict out. No network, no DOM, fully unit-testable.
 *
 * Every check has one of five states:
 *   pass | warn | fail | critical | unknown      ("info" is shown but never scored)
 * "unknown" lowers data COVERAGE. It never earns points, so missing data can not look like safety.
 */
import { isDead } from './chains.js';
import { same } from './sources.js';
import { analyzeBots } from './bots.js';
import { scamPatterns } from './patterns.js';

export const CATEGORIES = {
  trading: { label: 'Can you sell?', max: 25 },
  contract: { label: 'Contract powers', max: 20 },
  creator: { label: 'Creator history', max: 18 },
  liquidity: { label: 'Liquidity', max: 15 },
  holders: { label: 'Holders', max: 12 },
  bots: { label: 'Bots & fake volume', max: 10 },
  market: { label: 'Market behaviour', max: 7 },
  social: { label: 'Public presence', max: 3 },
};

const p1 = (n) => `${n >= 10 ? n.toFixed(0) : n.toFixed(1)}%`;
export const usd = (n) => (n === null || n === undefined ? '?' : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${n.toFixed(n < 10 ? 2 : 0)}`);
const DAY = 86_400_000;

const EXCHANGE = /\b(binance|coinbase|kraken|okx|bybit|kucoin|gate\.?io|bitget|huobi|htx|mexc|upbit|bitfinex|crypto\.com|gemini|robinhood|bitstamp|bithumb|bitvavo|revolut|exchange|hot ?wallet)\b/i;
const POOL = /\b(pair|pool|lp|amm|liquidity|vault authority|uniswap|pancake\w*|sushi\w*|raydium|orca|meteora|aerodrome|velodrome|camelot|curve|balancer|pump\s?(fun|swap)?)\b/i;
const LOCKER = /\b(lock(er|ed)?|unicrypt|uncx|team ?finance|pinklock|pinksale|streamflow|vesting|timelock)\b/i;

/** Team, treasury and deployer wallets stay in the concentration figures on purpose: they are the risk. */
export function classifyHolder(h, pools) {
  if (isDead(h.address) || /\b(burn|dead|null address|black hole)\b/i.test(h.tag)) return 'burned';
  if (pools.some((p) => same(p, h.address)) || h.kind === 'AMM' || POOL.test(h.tag)) return 'pool';
  if (h.locked || LOCKER.test(h.tag)) return 'locked';
  if (EXCHANGE.test(h.tag)) return 'exchange';
  return h.contract ? 'contract' : 'wallet';
}

export function analyze(f) {
  const checks = []; const caps = [];
  const add = (cat, id, status, title, detail, { hit = 0, weight = 1, source = '', tx, cap, kind } = {}) => {
    checks.push({ id, cat, status, title, detail, hit, weight, source, ...(tx ? { tx } : {}), ...(kind ? { kind } : {}) });
    if (cap !== undefined) caps.push({ cap, id, title });
  };
  /** Tri-state flag: true = bad, false = fine, null = unknown. */
  const tri = (cat, id, v, bad, good, title, opt) => {
    if (v === null || v === undefined) add(cat, id, 'unknown', title, 'No source could answer this.', { weight: opt.weight });
    else if (v) add(cat, id, opt.status || 'fail', title, bad, opt);
    else add(cat, id, 'pass', title, good, { weight: opt.weight, source: opt.source });
  };

  const { market: m, goplus: g, honeypot: hp, sim, contract: c, rug, sol, creator: cr, launcher, trades, gecko, snipers } = f;
  const evm = f.family === 'evm';
  const age = m.createdAt ? f.now - m.createdAt : null;
  const liq = m.totalLiquidity;
  const holderCount = g?.holderCount ?? rug?.holderCount ?? sol?.holderCount ?? null;
  /** Long-lived, widely held and deeply liquid: admin keys are then centralisation risk, not a scam signal. */
  const signs = [liq > 1e6, holderCount > 10_000, gecko?.rank <= 500 && !!gecko?.rank, g?.trusted === true || (g?.cex?.length || 0) > 0 || rug?.verified === true].filter(Boolean).length;
  // Several independent routes, so one unavailable source can not flip the verdict of a well-known token.
  const established = (age > 180 * DAY && signs >= 2) || (age > 365 * DAY && liq > 5e6) || (!!gecko?.rank && gecko.rank <= 300 && liq > 2.5e5);

  /* ---------------------------------------------------------------- trading */
  const votes = [];
  if (hp?.simulated || hp?.honeypot) votes.push({ source: 'Honeypot.is', bad: hp.honeypot });
  if (g && g.honeypot !== null) votes.push({ source: 'GoPlus', bad: g.honeypot || g.cannotSellAll === true });
  if (sim) votes.push({ source: 'ChainLens simulation', bad: sim.failed === sim.tested && (sim.tested > 1 || sim.buyOk === true) });
  // Passing is only evidence when real buyers were in the test group, or the market shows actual sells.
  if (sim && !sim.failed && sim.buyers === 0 && !(m.txns.h24?.sells > 0)) votes.pop();
  if (!evm && sol) votes.push({ source: 'GoPlus', bad: sol.nonTransferable === true });
  if (!evm && rug) votes.push({ source: 'RugCheck', bad: rug.risks.some((r) => /honeypot|non.?transferable/i.test(r.name)) });
  // Simulators fail on healthy tokens too. Many different wallets selling right now is direct evidence that selling works.
  const sellers = new Set((trades || []).filter((t) => t.kind === 'sell' && t.wallet).map((t) => t.wallet)).size;
  if (sellers >= 10) votes.push({ source: `${sellers} wallets that sold recently`, bad: false });
  const bad = votes.filter((v) => v.bad).map((v) => v.source); const ok = votes.filter((v) => !v.bad).map((v) => v.source);
  if (!votes.length) add('trading', 'sell', 'unknown', 'Selling', 'No source could test whether this token can be sold.', { weight: 3 });
  else if (bad.length && (bad.length >= ok.length || established === false && bad.length >= 2)) add('trading', 'sell', 'critical', 'Selling is blocked', `Confirmed by ${bad.join(' + ')}${ok.length ? `; ${ok.join(' + ')} disagrees` : ''}.`, { hit: 1, weight: 3, source: bad.join(', '), cap: ok.length ? 14 : 3, kind: 'honeypot' });
  else if (bad.length) add('trading', 'sell', 'fail', 'Sources disagree about selling', `${bad.join(' + ')} reports a sell restriction, ${ok.join(' + ')} does not.`, { hit: 0.5, weight: 3, source: bad.join(', '), cap: 45 });
  else add('trading', 'sell', 'pass', 'Selling works', `Shown by ${ok.join(' + ')}${sim ? ` (${sim.tested} real holder${sim.tested > 1 ? 's' : ''} simulated)` : ''}.`, { weight: 3, source: ok.join(', ') });

  if (g?.cannotSellAll) add('trading', 'sellAll', 'critical', 'You can not sell everything', 'The contract only lets you sell part of your balance.', { hit: 0.7, cap: established ? undefined : 20, source: 'GoPlus', kind: 'honeypot' });
  if (g?.cannotBuy) add('trading', 'buy', 'warn', 'Buying is restricted', 'The contract can refuse purchases.', { hit: 0.15, source: 'GoPlus' });
  if (hp?.testedHolders >= 5 && hp.failedHolders / hp.testedHolders > 0.2 && !bad.length) add('trading', 'holderFails', 'warn', `${hp.failedHolders} of ${hp.testedHolders} holders failed a sell test`, 'Honeypot.is could not sell from some wallets.', { hit: 0.25, source: 'Honeypot.is' });
  for (const x of (hp?.flags || []).filter((x) => !/honeypot|fail_rate|source|proxy/i.test(x.flag)).slice(0, 4)) add('trading', `hp_${x.flag}`, /critical|high/i.test(x.severity) ? 'fail' : 'warn', x.flag.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()), x.description, { hit: established ? 0 : /critical|high/i.test(x.severity) ? 0.25 : 0.1, source: 'Honeypot.is' });
  if (g?.cooldown) add('trading', 'cooldown', 'warn', 'Trading cooldown', 'The contract limits how often you can trade.', { hit: 0.1, source: 'GoPlus' });
  if (g?.antiWhale || c?.functions?.limits) add('trading', 'limits', 'info', 'Transaction or wallet limit', g?.antiWhaleModifiable ? 'A size limit exists and the owner can change it.' : 'The contract contains a size limit. Large sells may be refused.', {});
  if (sim && sim.failed && sim.failed < sim.tested) add('trading', 'selective', 'fail', 'Some wallets can not sell', `${sim.failed} of ${sim.tested} simulated holders were blocked. Wallets may be blacklisted individually.`, { hit: 0.5, source: 'ChainLens simulation', cap: 34, kind: 'honeypot' });
  else if (sim && sim.routerBlocked === sim.tested) add('trading', 'selective', 'warn', 'Approved transfers are restricted', 'Plain transfers to the pool work, but transfers made through an approval (as a DEX router does) failed.', { hit: 0.3, source: 'ChainLens simulation' });

  const worst = (a) => { const v = a.filter((x) => x !== null && x !== undefined); return v.length ? Math.max(...v) : null; };
  const buyTax = evm ? worst([hp?.simulated ? hp.buyTax : null, g?.buyTax, sim?.buyTax]) : worst([sol?.transferFee, rug?.transferFee]);
  const sellTax = evm ? worst([hp?.simulated ? hp.sellTax : null, g?.sellTax, sim?.sellTax]) : buyTax;
  for (const [id, label, v] of evm ? [['sellTax', 'Sell tax', sellTax], ['buyTax', 'Buy tax', buyTax], ...(worst([hp?.simulated ? hp.transferTax : null, g?.transferTax]) > 0 ? [['transferTax', 'Wallet transfer tax', worst([hp?.simulated ? hp.transferTax : null, g?.transferTax])]] : [])] : [['sellTax', 'Transfer fee', sellTax]]) {
    if (v === null) add('trading', id, 'unknown', label, 'Could not be measured.', {});
    else if (v >= 50) add('trading', id, 'critical', `${label} ${p1(v)}`, 'Most of your money is lost on this trade.', { hit: 1, cap: 10, kind: 'honeypot' });
    else if (v >= 25) add('trading', id, 'critical', `${label} ${p1(v)}`, 'Extreme tax.', { hit: 0.7, cap: 25 });
    else if (v >= 10) add('trading', id, 'fail', `${label} ${p1(v)}`, 'High tax.', { hit: 0.35, cap: 60 });
    else if (v >= 4) add('trading', id, 'warn', `${label} ${p1(v)}`, 'Noticeable tax on every trade.', { hit: 0.12 });
    else add('trading', id, 'pass', `${label} ${p1(v)}`, 'No meaningful tax.', {});
  }

  /* --------------------------------------------------------------- contract */
  if (evm) {
    const source = g?.openSource === true || f.source?.match || hp?.openSource === true ? true : g?.openSource === false || hp?.openSource === false ? false : null;
    tri('contract', 'source', source === null ? null : !source, 'The code is hidden, so nobody can review what it does.', 'Source code is public.', 'Source code', { hit: 0.35, weight: 2, cap: established ? undefined : 50 });
    const renounced = c?.renounced ?? (g?.owner !== null && g?.owner !== undefined && g.owner !== '' ? isDead(g.owner) : null);
    // Owner powers are harmless once ownership is provably gone and can not be taken back.
    const defused = renounced === true && g?.takeBack !== true && g?.hiddenOwner !== true && c?.proxy !== 'upgradeable';
    if (renounced === null && !c) add('contract', 'owner', 'unknown', 'Ownership', 'Owner could not be read.', {});
    else if (defused) add('contract', 'owner', 'pass', 'Ownership renounced', 'No wallet can use the owner functions.', {});
    else if (c && c.owner === null) add('contract', 'owner', 'info', 'No standard owner function', 'The contract does not expose an owner. Other admin roles are possible.', {});
    else add('contract', 'owner', 'warn', 'Ownership is active', 'A wallet still controls this contract.', { hit: established ? 0 : 0.05 });

    const power = (id, value, title, text, hit, cap) => {
      if (value === null || value === undefined) return add('contract', id, 'unknown', title, 'No source could answer this.', {});
      if (!value) return add('contract', id, 'pass', title, 'Not possible.', {});
      if (defused) return add('contract', id, 'pass', title, 'The function exists, but ownership is renounced.', {});
      if (established) return add('contract', id, 'warn', title, `${text} Common for large centralised tokens.`, { hit: hit / 4 });
      return add('contract', id, hit >= 0.5 ? 'critical' : 'fail', title, text, { hit, cap });
    };
    const has = (x) => (c?.exists ? !!c.functions[x] : null);
    const either = (a, b) => (a === true || b === true ? true : a === false ? false : null);
    power('mint', either(g?.mintable, g?.mintable === false ? null : has('mint')), 'Can create new tokens', 'The owner can mint new supply and dilute or crash the price.', 0.35, 60);
    power('changeBalance', g?.changeBalance, 'Can change balances', 'The owner can rewrite any wallet balance, including yours.', 0.9, 12);
    power('pause', either(g?.pausable, has('pause')), 'Can stop trading', 'The owner can pause transfers at any time.', 0.3, 60);
    power('blacklist', either(g?.blacklist, has('blacklist')), 'Can block wallets', 'Individual wallets can be prevented from selling.', 0.25, 64);
    power('tax', either(g?.taxModifiable, has('tax')), 'Can change tax', 'The tax can be raised after you have bought.', 0.2, 64);
    power('personalTax', g?.personalTax, 'Can tax you individually', 'A different tax can be set for chosen wallets, which works like a targeted honeypot.', 0.6, 30);
    tri('contract', 'hiddenOwner', g?.hiddenOwner, 'A concealed wallet keeps control even if ownership looks renounced.', 'None found.', 'Hidden owner', { hit: established ? 0.15 : 0.7, status: established ? 'warn' : 'critical', cap: established ? undefined : 25 });
    tri('contract', 'takeBack', g?.takeBack, 'Renounced ownership can be reclaimed.', 'Not possible.', 'Can take ownership back', { hit: established ? 0.1 : 0.6, status: established ? 'warn' : 'critical', cap: established ? undefined : 25 });
    if (g?.selfdestruct) add('contract', 'selfdestruct', 'fail', 'Self-destruct', 'The contract contains a self-destruct function.', { hit: established ? 0 : 0.3 });
    const proxy = c?.proxy === 'upgradeable' ? true : c?.exists ? false : g?.proxy ?? null;
    tri('contract', 'proxy', proxy, 'The code can be replaced later, so today\'s checks may not hold tomorrow.', 'The code can not be replaced.', 'Upgradeable code', { hit: established ? 0.05 : 0.3, status: 'warn', cap: established ? undefined : 64 });
    if (g?.externalCall) add('contract', 'external', 'warn', 'Calls other contracts', 'Transfers depend on outside code, which can change the outcome.', { hit: established ? 0 : 0.1, source: 'GoPlus' });
    const rp = f.rugpull;
    if (rp?.approvalAbuse) add('contract', 'approval', 'critical', 'Approval abuse', 'The contract can spend tokens without a proper approval.', { hit: 0.7, cap: established ? undefined : 20, source: 'GoPlus' });
    if (rp?.privilegeWithdraw) add('contract', 'withdraw', 'fail', 'Owner can withdraw funds', 'A privileged function can move assets out of the contract.', { hit: established ? 0.05 : 0.3, source: 'GoPlus' });
    if (rp?.withdrawMissing) add('contract', 'trapped', 'warn', 'Funds may be trapped', 'Assets can be sent to the contract but not withdrawn.', { hit: established ? 0 : 0.1, source: 'GoPlus' });
    if (f.badFingerprint) add('contract', 'clone', 'critical', 'Copy of a known scam contract', `Identical logic was used by ${f.badFingerprint.count || 'other'} flagged token(s).`, { hit: 1, cap: 8, source: 'ChainLens registry' });
  } else {
    const mint = rug && rug.mintAuthority !== undefined ? !!rug.mintAuthority : f.mint ? !!f.mint.mintAuthority : sol?.mintable ?? null;
    const freeze = rug && rug.freezeAuthority !== undefined ? !!rug.freezeAuthority : f.mint ? !!f.mint.freezeAuthority : sol?.freezable ?? null;
    const st = established ? 'warn' : 'critical';
    tri('contract', 'mint', mint, 'New tokens can be created at any time.', 'Mint authority is disabled.', 'Can create new tokens', { hit: established ? 0.08 : 0.6, weight: 2, status: st, cap: established ? undefined : 35 });
    tri('contract', 'freeze', freeze, 'Your wallet can be frozen so that you can not sell.', 'Freeze authority is disabled.', 'Can freeze wallets', { hit: established ? 0.08 : 0.7, weight: 2, status: st, cap: established ? undefined : 25 });
    tri('contract', 'metadata', rug?.mutable ?? sol?.metadataMutable ?? null, 'Name and logo can be changed later.', 'Name and logo are locked.', 'Changeable metadata', { hit: 0.08, status: 'warn' });
    tri('contract', 'balance', sol?.balanceMutable, 'An authority can move or destroy tokens in your wallet.', 'Not possible.', 'Can change balances', { hit: established ? 0.1 : 0.9, status: st, cap: established ? undefined : 12 });
    tri('contract', 'hook', sol?.transferHook, 'Extra code runs on every transfer and can block it.', 'No transfer hook.', 'Transfer hook', { hit: 0.3, status: 'warn', cap: established ? undefined : 60 });
  }
  const covered = /mint|freeze|mutable|metadata|honeypot|transferable|holder|ownership|correlation|liquidity|lp |creator|copycat|rugged|unlocked|concentrat/i;
  for (const r of (rug?.risks || []).filter((r) => r.level !== 'good' && r.level !== 'info' && !covered.test(r.name)).slice(0, 5)) add('contract', `rc_${r.name}`, r.level === 'danger' && !established ? 'fail' : 'warn', r.name, r.detail || '', { hit: established ? 0 : r.level === 'danger' ? 0.25 : 0.1, source: 'RugCheck' });
  if (g?.trusted || sol?.trusted || rug?.verified) add('contract', 'trusted', 'info', 'On a verified token list', `Listed by ${g?.trusted || sol?.trusted ? 'GoPlus' : 'Jupiter'}.`, {});
  if (g?.note) add('contract', 'note', 'info', 'Note from GoPlus', String(g.note).slice(0, 300), {});
  if (g?.airdropScam) add('contract', 'airdrop', 'critical', 'Airdrop scam', 'GoPlus lists this token as an airdrop scam.', { hit: 1, cap: 5, source: 'GoPlus' });
  if (g?.fakeToken) add('contract', 'fake', 'critical', 'Counterfeit token', 'GoPlus identifies this as a copy of a well-known token.', { hit: 1, cap: 5, source: 'GoPlus' });

  /* ---------------------------------------------------------------- creator */
  const flags = cr?.flags || [];
  const rugs = flags.filter((x) => x.type === 'CONFIRMED_RUG'); const hpots = flags.filter((x) => x.type === 'HONEYPOT_DEPLOYER');
  if (!cr) {
    add('creator', 'identity', 'unknown', 'Creator wallet', launcher?.factory ? 'Launched through a shared factory; the wallet behind it could not be resolved.' : 'The launching wallet could not be found.', { weight: 2 });
    add('creator', 'history', 'unknown', 'Earlier tokens', 'Unknown, because the creator is unknown.', { weight: 2 });
  } else {
    add('creator', 'identity', 'pass', 'Creator wallet found', launcher?.factory ? `Signed the launch through a factory contract (${launcher.confidence} confidence).` : 'Deployed the token directly.', { weight: 2, tx: launcher?.tx });
    if (rugs.length) add('creator', 'rugs', 'critical', rugs.length > 1 ? `Serial rugger: ${rugs.length} proven liquidity pulls` : 'This wallet has pulled liquidity before', rugs.slice(0, 3).map((x) => x.detail || x.token).join(' · '), { hit: 1, cap: rugs.length > 1 ? 4 : 10, tx: rugs[0].tx, source: 'ChainLens registry', kind: 'rugger' });
    if (hpots.length) add('creator', 'honeypots', 'critical', `Created ${hpots.length} unsellable token${hpots.length > 1 ? 's' : ''} before`, hpots.slice(0, 3).map((x) => x.detail || x.token).join(' · '), { hit: 1, cap: 8, source: 'ChainLens registry', kind: 'rugger' });
    for (const x of flags.filter((y) => y.type === 'LINKED_TO_RUGGER').slice(0, 1)) add('creator', 'linked', 'fail', 'Linked to a flagged wallet', x.detail, { hit: 0.6, cap: 34, tx: x.tx, source: 'ChainLens registry', kind: 'rugger' });
    for (const x of flags.filter((y) => y.type === 'DEV_DUMP').slice(0, 1)) add('creator', 'dump', 'fail', 'Has dumped an earlier token', x.detail, { hit: 0.4, cap: 49, tx: x.tx, source: 'ChainLens registry', kind: 'rugger' });
    if (g?.sameCreatorHoneypot && !hpots.length) add('creator', 'honeypots', established ? 'warn' : 'critical', 'Creator linked to honeypots', 'GoPlus connects the creating address to other honeypot tokens. A shared factory can cause this too.', { hit: launcher?.factory ? 0.4 : 0.8, cap: launcher?.factory ? 45 : 20, source: 'GoPlus', kind: 'rugger' });
    if (cr.reports === null) add('creator', 'reports', 'unknown', 'Abuse reports', 'The address database did not answer.', {});
    else if (cr.reports.length) add('creator', 'reports', established ? 'warn' : 'critical', 'Creator wallet is reported', `Reported for ${cr.reports.join(', ')}.`, { hit: established ? 0.1 : 0.9, cap: established ? undefined : 15, source: 'GoPlus', kind: 'rugger' });
    else add('creator', 'reports', 'pass', 'Abuse reports', 'No reports against this wallet.', { source: 'GoPlus' });
    const rate = cr.others.filter((t) => t.traded).length ? cr.dead / cr.others.filter((t) => t.traded).length : 0;
    if (!cr.historyKnown && cr.others.length < 3) add('creator', 'history', 'unknown', 'Earlier tokens', 'This wallet may have used launchpads whose full history is not available.', { weight: 2 });
    else if (cr.launches > 20) add('creator', 'history', 'fail', `Mass producer: ${cr.launches}+ tokens`, `${cr.dead} of the checked earlier tokens have no liquidity left. Dead tokens alone do not prove fraud.`, { hit: established ? 0.05 : 0.55, weight: 2, cap: established ? undefined : 49 });
    else if (cr.dead >= 3 && rate > 0.6) add('creator', 'history', 'fail', `${cr.dead} earlier tokens are dead`, `${cr.launches} launches in total. Dead tokens alone do not prove fraud.`, { hit: established ? 0.05 : 0.45, weight: 2, cap: established ? undefined : 55 });
    else if (cr.others.length > 3) add('creator', 'history', 'warn', `${cr.others.length} other tokens`, `${cr.dead} of them have no liquidity left.`, { hit: established ? 0 : 0.2, weight: 2 });
    else add('creator', 'history', 'pass', 'Earlier tokens', cr.others.length ? `${cr.others.length} other token(s), no bad pattern.` : 'No other tokens found for this wallet.', { weight: 2 });
  }
  if (rug?.rugged) add('creator', 'rugged', 'critical', 'This token is marked as rugged', 'RugCheck has recorded a rug pull on this token.', { hit: 1, cap: 3, source: 'RugCheck', kind: 'rugger' });
  const held = f.position?.heldPct ?? (rug?.creatorBalance && rug.supply ? (rug.creatorBalance / rug.supply) * 100 : null) ?? null;
  if (held !== null) {
    if (held > 20) add('creator', 'holding', 'critical', `Creator holds ${p1(held)}`, 'One sell order from this wallet can collapse the price.', { hit: 0.5, cap: established ? 60 : 34 });
    else if (held > 5) add('creator', 'holding', 'fail', `Creator holds ${p1(held)}`, 'Large enough to move the price sharply.', { hit: 0.25, cap: 64 });
    else add('creator', 'holding', 'pass', `Creator holds ${p1(held)}`, 'No large position left in this wallet.', {});
  }
  const pulls = f.removals?.removals || [];
  const bigPull = pulls.find((x) => x.share !== null && x.share >= 0.8);
  // Moving the pool to another version or DEX also starts with a full withdrawal. It is only a rug if the liquidity did not come back.
  if (bigPull && liq >= 50_000) add('liquidity', 'pull', 'fail', 'Creator withdrew and re-added liquidity', `${p1(bigPull.share * 100)} of a pool was withdrawn by the launching wallet. ${usd(liq)} is in the pools now.`, { hit: 0.4, cap: established ? undefined : 45, tx: bigPull.tx, source: 'On-chain events' });
  else if (bigPull) add('liquidity', 'pull', 'critical', 'Creator removed the liquidity', `${p1(bigPull.share * 100)} of the pool was withdrawn by the launching wallet.`, { hit: 1, cap: 3, tx: bigPull.tx, source: 'On-chain events', kind: 'rugger' });
  else if (pulls.length) add('liquidity', 'pull', 'fail', 'Creator has removed liquidity', `${pulls.length} withdrawal(s) signed by the launching wallet.`, { hit: 0.4, cap: established ? undefined : 40, tx: pulls[pulls.length - 1].tx, source: 'On-chain events' });

  /* -------------------------------------------------------------- liquidity */
  if (liq === null) add('liquidity', 'amount', 'unknown', 'Liquidity', 'Pool value unavailable.', { weight: 2 });
  else if (liq < 1000) add('liquidity', 'amount', 'critical', `Liquidity ${usd(liq)}`, 'There is practically nothing to sell into.', { hit: 0.9, weight: 2, cap: 18 });
  else if (liq < 10_000) add('liquidity', 'amount', 'fail', `Liquidity ${usd(liq)}`, 'Very thin: even small sells move the price a lot.', { hit: 0.4, weight: 2, cap: 60 });
  else if (liq < 50_000) add('liquidity', 'amount', 'warn', `Liquidity ${usd(liq)}`, 'Thin pool.', { hit: 0.15, weight: 2 });
  else add('liquidity', 'amount', 'pass', `Liquidity ${usd(liq)}`, `Across ${m.poolCount} pool(s).`, { weight: 2 });

  const lp = f.lp;
  if (!lp || lp.protectedPct === null) add('liquidity', 'lock', established ? 'info' : 'unknown', 'Liquidity lock', lp?.reason || 'No source could tell who controls the liquidity.', { weight: 2 });
  else if (lp.protectedPct >= 90) {
    const days = lp.endsAt ? (lp.endsAt - f.now) / DAY : null;
    if (days !== null && days < 0) add('liquidity', 'lock', 'fail', 'The liquidity lock has expired', 'The liquidity can be withdrawn at any time.', { hit: 0.5, weight: 2, cap: established ? undefined : 45 });
    else if (days !== null && days < 30) add('liquidity', 'lock', 'fail', `Lock ends in ${Math.ceil(days)} day(s)`, 'After that the liquidity can be withdrawn.', { hit: 0.4, weight: 2, cap: 60 });
    else add('liquidity', 'lock', 'pass', `${p1(lp.protectedPct)} of liquidity is burned or locked`, days ? `Lock lasts ${Math.floor(days)} days.` : 'It can not be withdrawn by the creator.', { weight: 2, source: lp.source });
  } else if (established) add('liquidity', 'lock', 'info', `${p1(lp.protectedPct)} of liquidity is locked`, 'Normal for established tokens with many liquidity providers.', {});
  else if (lp.protectedPct >= 50) add('liquidity', 'lock', 'warn', `Only ${p1(lp.protectedPct)} of liquidity is locked`, 'The rest can be withdrawn at any time.', { hit: 0.3, weight: 2, cap: 64 });
  else add('liquidity', 'lock', 'critical', `${p1(100 - lp.protectedPct)} of liquidity can be withdrawn`, lp.creatorPct > 50 ? `The creator holds ${p1(lp.creatorPct)} of it.` : 'It is neither burned nor locked.', { hit: 0.65, weight: 2, cap: lp.creatorPct > 50 ? 30 : 45, source: lp.source });
  if (m.poolCount > 1 && liq > 0) add('liquidity', 'pools', 'info', `${m.poolCount} pools`, `${p1(((m.liquidity || 0) / liq) * 100)} of liquidity is in the main pool.`, {});
  if (liq && m.mcap && liq > m.mcap * 1.2 && !established) add('liquidity', 'odd', 'warn', 'Liquidity exceeds market cap', 'Unusual. The supply or pool figures may be manipulated.', { hit: 0.15 });
  if (liq && m.fdv) { const r = (liq / m.fdv) * 100; if (r < 0.5 && !established) add('liquidity', 'ratio', 'fail', 'Paper valuation', `Liquidity is only ${r.toFixed(2)}% of the stated value.`, { hit: 0.2 }); else add('liquidity', 'ratio', 'pass', 'Liquidity vs valuation', `${p1(r)} of the stated value.`, {}); }

  /* ---------------------------------------------------------------- holders */
  const all = (f.holders || []).map((h) => ({ ...h, type: classifyHolder(h, f.pools) }));
  const real = all.filter((h) => h.type === 'wallet' || h.type === 'contract');
  const burned = all.filter((h) => h.type === 'burned').reduce((s, h) => s + h.pct, 0);
  const inPools = all.filter((h) => h.type === 'pool').reduce((s, h) => s + h.pct, 0);
  // Concentration is measured against supply that can actually move.
  const base = Math.max(1, 100 - burned);
  const top1 = real.length ? (Math.max(...real.map((h) => h.pct)) / base) * 100 : null;
  const top10 = real.length ? Math.min(100, (real.slice().sort((a, b) => b.pct - a.pct).slice(0, 10).reduce((s, h) => s + h.pct, 0) / base) * 100) : null;
  if (!all.length) { add('holders', 'top1', 'unknown', 'Largest holder', 'Holder list unavailable.', { weight: 2 }); add('holders', 'top10', 'unknown', 'Top 10 holders', 'Holder list unavailable.', { weight: 2 }); } else {
    const t1 = top1 ?? 0; const t10 = top10 ?? 0;
    if (t1 > 40 && !established) add('holders', 'top1', 'critical', `Largest holder has ${p1(t1)}`, 'One wallet can end this market on its own.', { hit: 0.8, weight: 2, cap: 30 });
    else if (t1 > 15) add('holders', 'top1', established ? 'warn' : 'fail', `Largest holder has ${p1(t1)}`, 'High concentration in one wallet.', { hit: established ? 0.1 : 0.4, weight: 2, cap: established ? undefined : 64 });
    else if (t1 > 7) add('holders', 'top1', 'warn', `Largest holder has ${p1(t1)}`, 'Noticeable position.', { hit: 0.1, weight: 2 });
    else add('holders', 'top1', 'pass', `Largest holder has ${p1(t1)}`, 'Pools, exchanges, lockers and burned tokens excluded.', { weight: 2 });
    if (t10 > 70 && !established) add('holders', 'top10', 'critical', `Top 10 hold ${p1(t10)}`, 'Nearly all supply is in a few wallets.', { hit: 0.5, weight: 2, cap: 40 });
    else if (t10 > 40) add('holders', 'top10', 'warn', `Top 10 hold ${p1(t10)}`, 'Concentrated supply.', { hit: 0.2, weight: 2 });
    else add('holders', 'top10', 'pass', `Top 10 hold ${p1(t10)}`, 'Reasonable distribution.', { weight: 2 });
    const part = (type) => { const l = all.filter((h) => h.type === type); return [l.length, l.reduce((s, h) => s + h.pct, 0)]; };
    if (burned > 1) add('holders', 'burned', 'info', `${p1(burned)} of supply is burned`, burned > 50 ? 'Shares above are measured against the supply that can still move.' : '', {});
    for (const [type, label] of [['exchange', 'exchange wallets'], ['contract', 'contracts'], ['locked', 'lockers']]) { const [n, p] = part(type); if (n) add('holders', `in_${type}`, 'info', `${p1(p)} in ${n} ${label}`, type === 'contract' ? 'Counted as holders, because their purpose is unknown.' : 'Not counted in the concentration.', {}); }
    const groups = {}; for (const h of real) if (h.type === 'wallet' && h.pct >= 0.3) (groups[h.pct.toFixed(2)] ||= []).push(h);
    const twin = Object.values(groups).filter((x) => x.length >= 3).flat();
    if (twin.length) add('holders', 'twins', 'warn', `${twin.length} wallets hold identical amounts`, 'Often one person using several wallets.', { hit: 0.25 });
  }
  if (holderCount === null) add('holders', 'count', 'unknown', 'Holder count', 'Unavailable.', {});
  else if (holderCount < 50) add('holders', 'count', 'fail', `${holderCount} holders`, 'Almost nobody holds this token.', { hit: 0.25, cap: 64 });
  else add('holders', 'count', 'pass', `${holderCount.toLocaleString('en-US')} holders`, '', {});
  if (rug?.insiders > 5) add('holders', 'insiders', 'fail', `${rug.insiders} connected insider wallets`, 'RugCheck traced these wallets to a common origin.', { hit: 0.4, cap: established ? undefined : 49, source: 'RugCheck' });
  if (snipers) {
    if (snipers.pct > 25) add('holders', 'snipers', 'fail', `${p1(snipers.pct)} bought in the first blocks`, `${snipers.wallets} wallet(s) bought at launch${snipers.launcherBought ? ', including the creator' : ''}. This is how insiders usually load up.`, { hit: 0.4, cap: established ? undefined : 55, source: 'On-chain events' });
    else if (snipers.pct > 8) add('holders', 'snipers', 'warn', `${p1(snipers.pct)} bought in the first blocks`, `${snipers.wallets} wallet(s) bought at launch.`, { hit: 0.15, source: 'On-chain events' });
    else add('holders', 'snipers', 'pass', 'Launch buyers', `${p1(snipers.pct)} of supply was bought in the first blocks.`, { source: 'On-chain events' });
  }

  /* ----------------------------------------------------------------- market */
  const ch = m.change; const h1 = Number(ch.h1) || 0; const h24 = Number(ch.h24) || 0; const h6 = Number(ch.h6) || 0;
  if (h1 <= -70 || h24 <= -90) add('market', 'crash', 'critical', 'Price has collapsed', `${h1.toFixed(0)}% in 1 h, ${h24.toFixed(0)}% in 24 h.`, { hit: 1, cap: 20 });
  else if (h1 <= -35 || h24 <= -65) add('market', 'crash', 'fail', 'Sharp fall', `${h1.toFixed(0)}% in 1 h, ${h24.toFixed(0)}% in 24 h.`, { hit: 0.5, cap: 60 });
  else if (h6 > 200 && h1 < -20) add('market', 'crash', 'fail', 'Pump turning into a dump', `+${h6.toFixed(0)}% in 6 h, ${h1.toFixed(0)}% in the last hour.`, { hit: 0.5, cap: 49 });
  else add('market', 'crash', 'pass', 'Price movement', `${h24 >= 0 ? '+' : ''}${h24.toFixed(1)}% in 24 h.`, {});
  const tx24 = m.txns.h24 || {};
  if ((tx24.buys || 0) > 40 && (tx24.sells || 0) === 0) add('market', 'nosells', 'critical', 'Nobody has sold', `${tx24.buys} buys and no sells in 24 h: typical for a honeypot.`, { hit: 1, cap: 15, kind: 'honeypot' });
  else if ((tx24.buys || 0) > 40 && tx24.buys / Math.max(1, tx24.sells) > 15) add('market', 'nosells', 'fail', 'Almost nobody sells', `${tx24.buys} buys, ${tx24.sells} sells in 24 h.`, { hit: 0.5, cap: 45 });
  else if ((tx24.buys || 0) >= 15 && (tx24.sells || 0) === 0) add('market', 'nosells', 'fail', 'Nobody has sold yet', `${tx24.buys} buys and no sells in 24 h.`, { hit: 0.5, cap: 34 });
  if (h24 > 500 && h1 < -30 && h1 > -70) add('market', 'pump', 'fail', 'Aggressive pump and dump', `+${h24.toFixed(0)}% in 24 h, ${h1.toFixed(0)}% in the last hour.`, { hit: 0.4, cap: 49 });
  if (h24 < -30 && h6 < -15 && h1 < 0) add('market', 'decline', 'warn', 'Continuous decline', `${h24.toFixed(0)}% in 24 h, ${h6.toFixed(0)}% in 6 h, ${h1.toFixed(0)}% in 1 h.`, { hit: 0.2 });
  const m5 = Number(ch.m5) || 0;
  if (Math.abs(m5) > 20) add('market', 'volatility', 'warn', `${m5 > 0 ? '+' : ''}${m5.toFixed(0)}% in five minutes`, 'Extreme short-term movement.', { hit: 0.15 });
  if (f.altPrice?.price && m.price) {
    const off = Math.abs(f.altPrice.price / m.price - 1) * 100;
    if (off > 15) add('market', 'price', 'warn', `Prices differ by ${off.toFixed(0)}%`, `DexScreener and ${f.altPrice.source} disagree. The price is moving fast or is being manipulated.`, { hit: 0.2, source: f.altPrice.source });
    else add('market', 'price', 'pass', 'Price confirmed', `${f.altPrice.source} shows the same price.`, { source: f.altPrice.source });
  }
  const unlocked = f.lp && f.lp.protectedPct !== null && f.lp.protectedPct < 50;
  if (!established && liq > 0 && ((liq < 5000 && h24 < -30 && h6 < -15) || (unlocked && liq < 10_000 && h24 < -50))) add('liquidity', 'drain', 'fail', 'Possible slow liquidity drain', `${usd(liq)} left while the price keeps falling.`, { hit: 0.35, cap: 40 });
  else add('liquidity', 'drain', liq === null ? 'unknown' : 'pass', 'Gradual drain', liq === null ? 'Pool value unavailable.' : 'No sign of the pool being emptied slowly.', { weight: 0.5 });
  const vol24 = Number(f.volume24 ?? m.volume.h24) || 0;
  if (!established && liq > 0 && liq < 20_000 && vol24 > liq * 2) add('liquidity', 'thin', 'warn', 'Easy target for sandwich bots', `${usd(liq)} pool with ${usd(vol24)} daily volume. Orders move the price a lot.`, { hit: 0.08 });

  /* ------------------------------------------------------------------- bots */
  const bot = analyzeBots({ trades, txns: f.poolStats?.txns || m.txns, volume24: vol24, liquidity: liq, estimated: f.tradesEstimated });
  for (const c of bot.checks) {
    // Market makers and arbitrage bots are normal on large tokens.
    const soft = established && c.hit > 0;
    add('bots', c.id, soft ? 'info' : c.status, c.title, soft ? `${c.detail} Common on large tokens, where market makers are active.` : c.detail, { hit: soft ? 0 : c.hit, weight: ['wash', 'ratio'].includes(c.id) ? 2 : 1, ...(c.strong ? { kind: 'wash' } : {}) });
  }
  if (!established && bot.strong >= 2) caps.push({ cap: bot.strong >= 4 ? 45 : 60, id: 'bots', title: 'Artificial volume' });

  /* ----------------------------------------------------------------- social */
  const info = m.info || {}; const links = (info.websites?.length || 0) + (info.socials?.length || 0);
  if (!links && gecko === null) add('social', 'presence', 'unknown', 'Public presence', 'The listing database did not answer.', {});
  else if (links || gecko?.listed) add('social', 'presence', 'pass', 'Public presence', [gecko?.listed ? `Listed on CoinGecko${gecko.rank ? ` (#${gecko.rank})` : ''}` : null, links ? `${links} link(s)` : null].filter(Boolean).join(', ') + '. Links are easy to fake, so this weighs little.', {});
  else add('social', 'presence', 'warn', 'No public presence', 'No website or social links found.', { hit: 0.7 });
  if (m.info) { const has = [['logo', info.imageUrl], ['website', info.websites?.length], ['X', info.socials?.some((s) => /twitter|x$/i.test(s.type || s.platform || ''))], ['Telegram', info.socials?.some((s) => /telegram/i.test(s.type || s.platform || ''))], ['Discord', info.socials?.some((s) => /discord/i.test(s.type || s.platform || ''))]]; add('social', 'links', 'info', 'Project links', `Found: ${has.filter((x) => x[1]).map((x) => x[0]).join(', ') || 'none'}. Missing: ${has.filter((x) => !x[1]).map((x) => x[0]).join(', ') || 'none'}.`, {}); }
  if (age !== null && age < DAY) add('social', 'age', 'warn', `Only ${age < 3_600_000 ? `${Math.max(1, Math.round(age / 60_000))} minutes` : `${Math.round(age / 3_600_000)} hours`} old`, 'Most rug pulls happen in the first days.', { hit: 0.5, cap: 70 });
  const older = (f.copycats || []).filter((x) => x.liquidity > Math.max(20_000, (liq || 0) * 3) && x.createdAt && m.createdAt && x.createdAt < m.createdAt);
  if (older.length && !established && !gecko?.listed) add('social', 'copycat', 'fail', 'Looks like a copy', `An older token with the same name has ${usd(older[0].liquidity)} in liquidity. Check that you have the right one.`, { hit: 0.6, cap: 45, kind: 'copycat' });

  const stats = { age, liq, holderCount, top1, top10, burned, inPools, buyTax, sellTax, established, heldByCreator: held, holders: all, bot };
  return { checks, stats, patterns: scamPatterns(checks), ...score(checks, caps, established) };
}

export function score(checks, caps, established = false) {
  const breakdown = []; let got = 0; let max = 0; let cov = 0; let covMax = 0;
  for (const [key, c] of Object.entries(CATEGORIES)) {
    const list = checks.filter((x) => x.cat === key && x.status !== 'info');
    const w = list.reduce((s, x) => s + x.weight, 0); const known = list.filter((x) => x.status !== 'unknown').reduce((s, x) => s + x.weight, 0);
    const coverage = w ? known / w : 0;
    const part = Math.max(0, 1 - list.reduce((s, x) => s + x.hit, 0));
    breakdown.push({ key, label: c.label, max: c.max, pct: coverage ? Math.round(part * 100) : null, coverage: Math.round(coverage * 100) });
    got += part * c.max * coverage; max += c.max * coverage; cov += c.max * coverage; covMax += c.max;
  }
  const coverage = Math.round((cov / covMax) * 100);
  let pct = max ? Math.round((got / max) * 100) : 0;
  const cap = caps.filter((x) => x.cap !== undefined).sort((a, b) => a.cap - b.cap)[0] || null;
  if (cap) pct = Math.min(pct, cap.cap);
  // Several independent serious findings are worse than the worst one alone.
  const severe = caps.filter((x) => x.cap <= 49).length;
  if (severe >= 3) pct = Math.min(pct, 14);
  const sellUnknown = checks.some((x) => x.id === 'sell' && x.status === 'unknown');
  // Without knowing what the owner can do there is no basis for calling a small token acceptable.
  const blindContract = !established && breakdown.find((b) => b.key === 'contract').coverage < 45;
  const thin = coverage < 60 || sellUnknown || blindContract;
  if (thin) pct = Math.min(pct, 49);
  let verdict; let level;
  if (pct < 15) [verdict, level] = ['EXTREME RISK', 'scam'];
  else if (pct < 35) [verdict, level] = ['HIGH RISK', 'danger'];
  else if (thin) [verdict, level] = ['NOT ENOUGH DATA', 'unknown'];
  else if (pct < 65) [verdict, level] = ['ELEVATED RISK', 'risk'];
  else if (pct < 85) [verdict, level] = ['MODERATE RISK', 'warn'];
  else [verdict, level] = ['LOW RISK', 'safe'];
  const order = { critical: 0, fail: 1, warn: 2 };
  const reasons = checks.filter((x) => x.status in order).sort((a, b) => order[a.status] - order[b.status] || b.hit - a.hit);
  const summary = level === 'unknown' ? `${blindContract && coverage >= 60 ? 'No source could say what the contract owner is able to do' : `Only ${coverage}% of the checks could be completed`}, so this token can not be judged. Treat it as risky.`
    : reasons.length ? reasons.slice(0, 3).map((x) => x.title).join('. ') + '.' : 'No known risk pattern was found. That is not a guarantee.';
  return { score: pct, coverage, verdict, level, breakdown, limitedBy: cap, reasons, summary, counts: { total: checks.length, pass: checks.filter((x) => x.status === 'pass').length, unknown: checks.filter((x) => x.status === 'unknown').length } };
}
