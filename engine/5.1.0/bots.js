/**
 * Bot and trade-pattern analysis. Pure: pool statistics and individual trades in, checks and figures out.
 * Pool statistics count unique buyers per time window; single trades carry the wallet, second and block.
 */
export const WINDOWS = ['m5', 'm15', 'm30', 'h1', 'h6', 'h24'];
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
/** Coefficient of variation: 0 = every value identical, above ~0.5 = normal market. */
const spread = (a) => { const m = avg(a); return m > 0 ? Math.sqrt(avg(a.map((x) => (x - m) ** 2))) / m : 0; };
const group = (a, key) => { const m = new Map(); for (const x of a) { const k = key(x); if (k === null) continue; m.has(k) ? m.get(k).push(x) : m.set(k, [x]); } return m; };
const money = (n) => `$${n < 10 ? n.toFixed(2) : Math.round(n).toLocaleString('en-US')}`;

/** Buys and sells per time window, with trades per unique wallet when the source counts wallets. */
export function windowsOf(txns) {
  return WINDOWS.filter((w) => txns?.[w]).map((w) => {
    const { buys = 0, sells = 0, buyers = null, sellers = null } = txns[w];
    return { w, buys, sells, buyers, sellers, buyRatio: buyers ? buys / buyers : null, sellRatio: sellers ? sells / sellers : null };
  });
}

/** Per-wallet view: which wallets behave like software, and why. */
function botWallets(trades) {
  const out = [];
  for (const [wallet, list] of group(trades, (t) => t.wallet)) {
    const buy = list.filter((t) => t.kind === 'buy').reduce((s, t) => s + t.usd, 0); const sell = list.filter((t) => t.kind === 'sell').reduce((s, t) => s + t.usd, 0);
    const why = [];
    const gaps = list.slice(1).map((t, i) => t.t - list[i].t);
    const roundTrip = list.length >= 4 && Math.min(buy, sell) / Math.max(buy, sell, 1) > 0.8;
    if (roundTrip) why.push('buys and sells the same value');
    if (list.length >= 6 && avg(gaps) > 2000 && spread(gaps) < 0.15) why.push('trades on a timer');
    if (list.length >= 5 && spread(list.map((t) => t.usd)) < 0.03) why.push('always the same size');
    const perSecond = Math.max(...[...group(list, (t) => Math.floor(t.t / 1000)).values()].map((x) => x.length));
    if (perSecond >= 3) why.push(`${perSecond} trades in one second`);
    if (list.length >= 20 && list.length / trades.length > 0.1) why.push(`${list.length} of the last ${trades.length} trades`);
    out.push({ wallet, trades: list.length, buy, sell, usd: buy + sell, roundTrip, why });
  }
  return out.sort((a, b) => b.trades - a.trades);
}

/** Same wallet buys and sells inside one block while somebody else buys in that block. */
function sandwiches(trades) {
  let n = 0; const by = new Set();
  for (const list of group(trades, (t) => t.block ?? null).values()) {
    if (list.length < 3) continue;
    for (const [w, own] of group(list, (t) => t.wallet)) if (own.some((t) => t.kind === 'buy') && own.some((t) => t.kind === 'sell') && list.some((t) => t.wallet && t.wallet !== w && t.kind === 'buy')) { n++; by.add(w); }
  }
  return { count: n, wallets: by.size };
}

/**
 * @param {{trades:Array|null, txns:object|null, volume24:number|null, liquidity:number|null}} f
 * estimated: trade values were computed with today's price, so checks on dollar amounts are skipped.
 * Check statuses follow analyze.js. `strong` marks evidence of fake volume that may cap the score.
 */
export function analyzeBots({ trades, txns, volume24, liquidity, estimated = false }) {
  const checks = []; const add = (id, status, title, detail, hit = 0, strong = false) => checks.push({ id, status, title, detail, hit, strong });
  const step = (v, limits) => limits.findIndex((x) => v >= x); // limits from worst to mildest
  const STATUS = ['critical', 'fail', 'warn'];

  /* ------------------------------------------------ unique wallets per window */
  const windows = windowsOf(txns); const counted = windows.filter((w) => w.buyers !== null || w.sellers !== null);
  // A handful of trades says nothing about a ratio.
  const worst = Math.max(0, ...counted.flatMap((w) => [w.buys >= 20 ? w.buyRatio : 0, w.sells >= 20 ? w.sellRatio : 0]));
  if (!counted.length) add('ratio', 'unknown', 'Trades per wallet', 'No source counted unique buyers.');
  else {
    const i = step(worst, [10, 5, 3]);
    if (i >= 0) add('ratio', STATUS[i], `${worst.toFixed(1)} trades per wallet`, ['A few wallets produce nearly all trades. This is automated trading.', 'The same wallets trade over and over. Strong bot indicator.', 'More repetition than in a normal market.'][i], [0.7, 0.4, 0.15][i], i < 2);
    else add('ratio', 'pass', 'Trades per wallet', worst ? `${worst.toFixed(1)} at most. Normal.` : 'Too few trades to show repetition.');
    const h1 = counted.find((w) => w.w === 'h1'); const h24 = counted.find((w) => w.w === 'h24');
    if (h1?.buyers >= 10 && h24?.buyers) { const x = h1.buyers / (h24.buyers / 24); add('trend', 'info', x >= 5 ? 'Buyers are spiking' : 'Buyer trend', `${h1.buyers} buyers in the last hour, ${x.toFixed(1)}x the daily average.`); }
  }
  if (liquidity > 0 && volume24 !== null && volume24 !== undefined) {
    const x = volume24 / liquidity; const i = step(x, [20, 10, 5]);
    if (i >= 0) add('turnover', STATUS[i], `Volume is ${x.toFixed(0)}x the liquidity`, ['Almost certainly inflated volume.', 'Far more volume than a pool this size normally has.', 'High turnover for the pool size.'][i], [0.5, 0.3, 0.1][i], i < 2);
    else add('turnover', 'pass', 'Volume vs liquidity', `${x.toFixed(1)}x per day. Normal.`);
  } else add('turnover', 'unknown', 'Volume vs liquidity', 'Pool value or volume unavailable.');

  /* -------------------------------------------------------- individual trades */
  const list = (trades || []).filter((t) => t.t > 0).sort((a, b) => a.t - b.t); const n = list.length;
  if (n < 10) {
    for (const [id, title] of [['wash', 'Wash trading'], ['identical', 'Identical trade sizes'], ['cluster', 'Same-second trades'], ['streak', 'Buy streak'], ['uniform', 'Trade size variety'], ['sandwich', 'Sandwich attacks'], ['selloff', 'Sell size vs buy size']]) add(id, 'unknown', title, n ? `Only ${n} trades so far.` : 'Individual trades unavailable.');
    return { checks, windows, worst, count: n, wallets: null, share: null, level: 'unknown', top: [], identical: [], clusters: [], whales: 0, micro: 0, streak: 0, avgBuy: null, avgSell: null, sandwich: null, strong: checks.filter((c) => c.strong).length };
  }
  const total = list.reduce((s, t) => s + t.usd, 0) || 1; const buys = list.filter((t) => t.kind === 'buy'); const sells = list.filter((t) => t.kind === 'sell');
  const top = botWallets(list); const bots = top.filter((w) => w.why.length); const known = list.some((t) => t.wallet);
  const roundTrip = top.filter((w) => w.roundTrip).reduce((s, w) => s + w.usd, 0) / total;
  const share = known ? bots.reduce((s, w) => s + w.trades, 0) / n : null;

  if (!known) add('wash', 'unknown', 'Wash trading', 'The source did not name the trading wallets.');
  else if (roundTrip > 0.4) add('wash', roundTrip > 0.7 ? 'critical' : 'fail', 'Wash trading', `${(roundTrip * 100).toFixed(0)}% of volume comes from wallets buying and selling the same value.`, roundTrip > 0.7 ? 0.7 : 0.5, true);
  else if (roundTrip > 0.2) add('wash', 'warn', 'Some round-trip trading', `${(roundTrip * 100).toFixed(0)}% of volume comes from wallets buying and selling the same value.`, 0.15);
  else add('wash', 'pass', 'Wash trading', 'No meaningful volume goes back and forth between the same wallets.');
  if (known) {
    const s = Math.round(share * 100); const i = step(share, [0.7, 0.45, 0.2]);
    if (i >= 0) add('share', i === 0 ? 'fail' : 'warn', `About ${s}% of trades look automated`, `${bots.length} of ${top.length} wallets behave like bots.`, [0.4, 0.2, 0.08][i]);
    else add('share', 'pass', 'Automated trades', `About ${s}% of the last ${n} trades look automated.`);
    if (n >= 50 && n / top.length > 8) add('few', 'fail', `Only ${top.length} wallets trade`, `They made the last ${n} trades.`, 0.4, true);
  }

  const identical = [...group(list.filter((t) => t.usd >= 1), (t) => t.usd.toFixed(2))].filter(([, l]) => l.length >= 3).map(([usd, l]) => ({ usd: Number(usd), n: l.length, wallets: new Set(l.map((t) => t.wallet)).size })).sort((a, b) => b.n - a.n);
  { const x = identical[0]; const i = x ? step(x.n / Math.max(1, n / 100), [15, 8, 4]) : -1; // per 100 trades
    if (i >= 0 && x.n >= 4) add('identical', STATUS[i], `${x.n} trades of exactly ${money(x.usd)}`, `Made by ${x.wallets} wallet(s). People rarely trade identical amounts.`, [0.5, 0.35, 0.12][i], i < 2);
    else add('identical', 'pass', 'Identical trade sizes', x ? `${x.n} at most. Normal.` : 'None found.'); }

  const clusters = [...group(list, (t) => Math.floor(t.t / 1000))].filter(([, l]) => l.length >= 3).map(([s, l]) => ({ at: s * 1000, n: l.length, wallets: new Set(l.map((t) => t.wallet)).size, buys: l.filter((t) => t.kind === 'buy').length })).sort((a, b) => b.n - a.n);
  { // A busy market has several trades per second by itself, so compare with its own pace.
    const pace = n / Math.max(1, (list[n - 1].t - list[0].t) / 1000); const x = clusters[0]; const odd = x && x.n > pace * 5; const i = odd ? step(x.n, [10, 5, 3]) : -1;
    if (i >= 0) add('cluster', i === 0 ? 'fail' : 'warn', `${x.n} trades in the same second`, `${x.buys} buys by ${x.wallets} wallet(s). Typical for sniper bots or bundled wallets.`, [0.35, 0.18, 0.05][i]);
    else add('cluster', 'pass', 'Same-second trades', x ? 'In line with the trading pace.' : 'None found.'); }

  let streak = 0; let run = 0; for (const t of list) { run = t.kind === 'buy' ? run + 1 : 0; streak = Math.max(streak, run); }
  { const i = step(streak, [50, 30, 15]); if (i >= 0) add('streak', i === 0 ? 'fail' : 'warn', `${streak} buys in a row`, 'No sells in between. Coordinated buying, or holders who can not sell.', [0.4, 0.25, 0.1][i]); else add('streak', 'pass', 'Buy streak', `${streak} in a row at most.`); }
  if (n >= 20 && list.slice(-50).every((t) => t.kind === 'buy')) add('onlybuys', 'fail', 'The latest trades are all buys', `${Math.min(50, n)} trades without a single sell.`, 0.3);

  const cv = spread(list.map((t) => t.usd).filter((x) => x > 0));
  if (n < 20) add('uniform', 'unknown', 'Trade size variety', 'Too few trades.');
  else if (cv < 0.3) add('uniform', 'fail', 'Trade sizes are too uniform', `Variation ${cv.toFixed(2)}. A normal market is above 0.5.`, 0.35, true);
  else add('uniform', 'pass', 'Trade size variety', `Variation ${cv.toFixed(2)}. Looks natural.`);
  const skip = (id, title) => add(id, 'unknown', title, 'Historic trade values are unavailable.');
  const micro = estimated ? null : list.filter((t) => t.usd > 0 && t.usd < 1).length;
  if (estimated) skip('micro', 'Micro-trade spam'); else if (micro > n * 0.5) add('micro', 'warn', `${Math.round((micro / n) * 100)}% of trades are under $1`, 'Tiny trades inflate the transaction count.', 0.2, true); else add('micro', 'pass', 'Micro-trade spam', `${micro} of ${n} trades under $1.`);
  const round = list.filter((t) => t.usd >= 10 && Math.abs(t.usd - Math.round(t.usd / 5) * 5) < 0.02).length;
  if (!estimated && n > 20 && round > n * 0.4) add('round', 'warn', `${Math.round((round / n) * 100)}% of trades are round amounts`, 'Scripts often use fixed amounts.', 0.12);

  const avgBuy = estimated ? null : avg(buys.map((t) => t.usd)); const avgSell = estimated ? null : avg(sells.map((t) => t.usd));
  if (estimated) skip('selloff', 'Sell size vs buy size'); else if (buys.length < 5 || sells.length < 5) add('selloff', 'unknown', 'Sell size vs buy size', 'Too few buys or sells to compare.');
  else { const x = avgSell / Math.max(avgBuy, 0.01); const i = avgSell > 100 ? step(x, [10, 5, 3]) : -1;
    if (i >= 0) add('selloff', i === 0 ? 'fail' : 'warn', `Sells are ${x.toFixed(0)}x larger than buys`, `Average sell ${money(avgSell)}, average buy ${money(avgBuy)}. Large holders are selling to small buyers.`, [0.45, 0.25, 0.08][i]);
    else add('selloff', 'pass', 'Sell size vs buy size', `Average sell ${money(avgSell)}, average buy ${money(avgBuy)}.`); }
  const whales = estimated ? null : list.filter((t) => t.usd > 500 && t.usd > (avgBuy || 1) * 10).length;
  if (!estimated) add('whales', whales > 5 ? 'warn' : 'info', whales > 5 ? `${whales} whale trades` : 'Whale trades', whales ? `${whales} trades over $500 and 10x the average buy.` : 'None among the latest trades.', whales > 5 ? 0.05 : 0);
  const sandwich = known && list.some((t) => t.block) ? sandwiches(list) : null;
  if (!sandwich) add('sandwich', 'unknown', 'Sandwich attacks', 'Block data unavailable.');
  else if (sandwich.count >= 2) add('sandwich', 'warn', `${sandwich.count} likely sandwich attacks`, `${sandwich.wallets} wallet(s) bought and sold around other buyers in the same block. Use low slippage.`, 0.15);
  else add('sandwich', 'pass', 'Sandwich attacks', 'None seen in the latest trades.');

  const strong = checks.filter((c) => c.strong).length; const pct = share ?? 0;
  const level = strong >= 2 || pct >= 0.7 ? 'high' : strong || pct >= 0.45 ? 'elevated' : pct >= 0.2 ? 'some' : 'low';
  return { checks, windows, worst, count: n, wallets: known ? top.length : null, share, level, top: top.slice(0, 10), identical: identical.slice(0, 6), clusters: clusters.slice(0, 6), whales, micro, streak, avgBuy, avgSell, sandwich, buys: buys.length, sells: sells.length, roundTrip, strong };
}
