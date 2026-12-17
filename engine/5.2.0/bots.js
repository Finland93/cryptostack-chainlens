/**
 * Bot and trade-pattern analysis: the heart of ChainLens. Pure: pool statistics and individual trades in, checks out.
 *
 * Every check and threshold of ChainLens 4 is kept as it was, with its original point value (`hit` = points / 15), and applies to
 * EVERY token: bots trade on PEPE just as they do on a scam. The wallet-level checks that came with version 5 are added on top.
 * Group "bots" was v4's bot detection, group "trades" was v4's trade patterns.
 */
export const WINDOWS = ['m5', 'm15', 'm30', 'h1', 'h6', 'h24'];
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
/** Coefficient of variation: 0 = every value identical, above ~0.5 = normal market. */
const spread = (a) => { const m = avg(a); return m > 0 ? Math.sqrt(avg(a.map((x) => (x - m) ** 2))) / m : 0; };
const group = (a, key) => { const m = new Map(); for (const x of a) { const k = key(x); if (k === null) continue; m.has(k) ? m.get(k).push(x) : m.set(k, [x]); } return m; };
const money = (n) => `$${n < 10 ? n.toFixed(2) : Math.round(n).toLocaleString('en-US')}`;
const NAME = { m5: '5 minutes', m15: '15 minutes', m30: '30 minutes', h1: '1 hour', h6: '6 hours', h24: '24 hours', sample: 'the latest trades' };

/** Buys and sells per time window, with trades per unique wallet when the source counts wallets. */
export function windowsOf(txns) {
  return WINDOWS.filter((w) => txns?.[w]).map((w) => {
    const { buys = 0, sells = 0, buyers = null, sellers = null } = txns[w]; const buyRatio = buyers ? buys / buyers : null; const sellRatio = sellers ? sells / sellers : null;
    return { w, buys, sells, buyers, sellers, buyRatio, sellRatio, level: buyRatio === null ? null : buyRatio > 10 ? 'critical' : buyRatio > 5 ? 'high' : buyRatio > 3 ? 'medium' : 'low' };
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
 * @param {{trades:Array|null, txns:object|null, volume24:number|null, liquidity:number|null, jupiter?:object|null}} f
 * estimated: trade values were computed with today's price and times from block numbers.
 * `critical` (v4: isCritical) caps the total score. `detect` raises the scam pattern even when the check itself is only a caution.
 */
export function analyzeBots({ trades, txns, volume24, liquidity, estimated = false, jupiter = null }) {
  const checks = []; const add = (cat, id, status, title, detail, hit = 0, x = {}) => checks.push({ cat, id, status, title, detail, hit, weight: 1, ...x });
  const over = (v, limits) => limits.findIndex((x) => v > x); const from = (v, limits) => limits.findIndex((x) => v >= x); // limits from worst to mildest
  const STATUS = ['critical', 'fail', 'warn'];

  /* ------------------------------------------------ bot activity: unique wallets per window */
  const windows = windowsOf(txns); const named = (trades || []).filter((t) => t.wallet && t.t > 0);
  // Without pool statistics the same ratio is counted from the latest trades themselves.
  if (named.length >= 10 && !windows.some((w) => w.buyers > 0 || w.sellers > 0)) { const side = (k) => named.filter((t) => t.kind === k); const uniq = (l) => new Set(l.map((t) => t.wallet)).size; const b = side('buy'); const s = side('sell'); windows.push(windowsOf({ h24: { buys: b.length, sells: s.length, buyers: uniq(b), sellers: uniq(s) } }).map((w) => ({ ...w, w: 'sample' }))[0]); }
  const counted = windows.filter((w) => w.buyers > 0 || w.sellers > 0);
  const worst = Math.max(0, ...counted.map((w) => w.buyRatio || 0)); const worstSell = Math.max(0, ...counted.filter((w) => w.sells >= 10).map((w) => w.sellRatio || 0));
  if (!counted.length) add('bots', 'ratio', 'unknown', 'Buys per buyer', 'No source counted unique buyers.', 0, { weight: 3 });
  else {
    const at = counted.find((w) => w.buyRatio === worst); const i = over(worst, [15, 10, 5, 3, 2]);
    if (i >= 0) add('bots', 'ratio', ['critical', 'critical', 'fail', 'warn', 'warn'][i], [`Extreme bot trading: ${worst.toFixed(1)} buys per buyer`, `Heavy bot activity: ${worst.toFixed(1)} buys per buyer`, `Bots are active: ${worst.toFixed(1)} buys per buyer`, `Elevated bot signs: ${worst.toFixed(1)} buys per buyer`, `Mild repetition: ${worst.toFixed(1)} buys per buyer`][i],
      `Worst window: ${NAME[at.w]}, ${at.buys} buys by ${at.buyers} wallet(s). ${['Automated wash trading.', 'A few wallets make nearly all purchases.', 'The same wallets buy over and over.', 'More repetition than in a normal market.', 'Slightly above a normal market.'][i]}`, [1, 0.87, 0.67, 0.4, 0.2][i], { weight: 3, critical: i < 2, minor: i === 4 });
    else add('bots', 'ratio', 'pass', 'Buys per buyer', worst ? `${worst.toFixed(1)} at most. Normal.` : 'No buys yet.', 0, { weight: 3 });
    const j = over(worstSell, [10, 5, 3]);
    if (j >= 0) add('bots', 'sellratio', STATUS[j] === 'critical' ? 'fail' : STATUS[j], `${worstSell.toFixed(1)} sells per seller`, 'The same wallets sell again and again, which is typical for automated trading.', [0.3, 0.2, 0.07][j]);
    else add('bots', 'sellratio', 'pass', 'Sells per seller', worstSell ? `${worstSell.toFixed(1)} at most. Normal.` : 'Too few sells to show repetition.');
    const h1 = counted.find((w) => w.w === 'h1'); const h24 = counted.find((w) => w.w === 'h24');
    if (h1?.buyers > 0 && h24?.buyers > 0) { const x = h1.buyers / (h24.buyers / 24); add('bots', 'trend', x >= 5 ? 'warn' : 'pass', x >= 5 ? 'Buyers are spiking' : 'Buyer trend', `${h1.buyers} buyers in the last hour, ${x.toFixed(1)}x the daily average.`, x >= 5 ? 0.05 : 0); }
    for (const w of counted) if (w.w !== 'sample' && w.buyers > 10 && !w.sellers) add('bots', `nosell_${w.w}`, 'fail', `${w.buys} buys and no sells in ${NAME[w.w]}`, 'Accumulation before a dump, or holders who can not sell.', 0.2, { detect: 'honeypot' });
  }
  if (liquidity > 0 && volume24 !== null && volume24 !== undefined) {
    const x = volume24 / liquidity; const i = over(x, [15, 10, 5]);
    if (i >= 0) add('bots', 'turnover', STATUS[i], `Volume is ${x.toFixed(1)}x the liquidity`, ['Almost certainly fake volume.', 'Suspicious volume for a pool this size.', 'Elevated turnover.'][i], [0.8, 0.27, 0.13][i], { detect: 'wash' });
    else add('bots', 'turnover', 'pass', 'Volume vs liquidity', `${x.toFixed(1)}x per day. Normal.`);
  } else add('bots', 'turnover', 'unknown', 'Volume vs liquidity', 'Pool value or volume unavailable.');
  const day = windows.find((w) => w.w === 'h24');
  if (day?.buys > 0 && day.sells > 0) {
    const x = day.buys / day.sells;
    if (x > 20) add('bots', 'asymmetry', 'fail', `${x.toFixed(0)} buys for every sell`, 'Extremely one-sided: only buying, almost no selling.', 0.2);
    else if (x > 8) add('bots', 'asymmetry', 'warn', `${x.toFixed(1)} buys for every sell`, 'One-sided trading.', 0.05);
    else add('bots', 'asymmetry', 'pass', 'Buy and sell balance', `${x.toFixed(1)} buys for every sell in 24 h.`);
  }
  if (jupiter?.organicLabel) {
    const share = jupiter.organicShare === null ? '' : ` ${(jupiter.organicShare * 100).toFixed(1)}% of the 24 h volume counts as organic.`; const text = `Organic score ${Math.round(jupiter.organicScore)}/100.${share}`;
    if (jupiter.organicLabel === 'low') add('bots', 'organic', 'fail', 'Jupiter sees little real trading', text, 0.3, { source: 'Jupiter', detect: 'wash' });
    else if (jupiter.organicLabel === 'medium') add('bots', 'organic', 'warn', 'Jupiter sees mixed trading', text, 0.1, { source: 'Jupiter' });
    else if (jupiter.organicShare !== null && jupiter.organicShare < 0.1) add('bots', 'organic', 'warn', `Only ${(jupiter.organicShare * 100).toFixed(1)}% of the volume is organic`, `Jupiter attributes the rest to bots and arbitrage. Organic score ${Math.round(jupiter.organicScore)}/100.`, 0.1, { source: 'Jupiter', detect: 'wash' });
    else add('bots', 'organic', 'pass', 'Real trading according to Jupiter', text, 0, { source: 'Jupiter' });
  }

  /* -------------------------------------------------------- trade patterns: individual trades */
  const list = (trades || []).filter((t) => t.t > 0).sort((a, b) => a.t - b.t); const n = list.length;
  const result = (x) => { const critical = checks.filter((c) => c.critical); return { checks, windows, worst, count: n, critical: new Set(critical.map((c) => c.cat)).size, ...x }; };
  if (!n) {
    for (const [id, title] of [['identical', 'Identical trade sizes'], ['cluster', 'Same-second trades'], ['streak', 'Buy streak'], ['selloff', 'Sell size vs buy size'], ['micro', 'Micro-trade spam'], ['round', 'Round amounts'], ['uniform', 'Trade size variety'], ['sandwich', 'Sandwich attacks']]) add('trades', id, 'unknown', title, 'Individual trades unavailable.');
    add('bots', 'wash', 'unknown', 'Wash trading', 'Individual trades unavailable.');
    const r = over(worst, [10, 5, 3]);
    return result({ wallets: null, share: null, level: !counted.length ? 'unknown' : r < 0 ? 'low' : ['high', 'elevated', 'some'][r], top: [], identical: [], clusters: [], whales: null, micro: null, streak: 0, avgBuy: null, avgSell: null, sandwich: null, roundTrip: null });
  }
  const total = list.reduce((s, t) => s + t.usd, 0) || 1; const buys = list.filter((t) => t.kind === 'buy'); const sells = list.filter((t) => t.kind === 'sell');
  const top = botWallets(list); const bots = top.filter((w) => w.why.length); const known = list.some((t) => t.wallet);
  const roundTrip = top.filter((w) => w.roundTrip).reduce((s, w) => s + w.usd, 0) / total;
  const share = known && n >= 10 ? bots.reduce((s, w) => s + w.trades, 0) / n : null;

  if (!known || n < 10) add('bots', 'wash', 'unknown', 'Wash trading', known ? `Only ${n} trades so far.` : 'The source did not name the trading wallets.');
  else if (roundTrip > 0.4) add('bots', 'wash', roundTrip > 0.7 ? 'critical' : 'fail', 'Wash trading', `${(roundTrip * 100).toFixed(0)}% of volume comes from wallets buying and selling the same value.`, roundTrip > 0.7 ? 0.7 : 0.5, { critical: roundTrip > 0.7 });
  else if (roundTrip > 0.2) add('bots', 'wash', 'warn', 'Some round-trip trading', `${(roundTrip * 100).toFixed(0)}% of volume comes from wallets buying and selling the same value.`, 0.15);
  else add('bots', 'wash', 'pass', 'Wash trading', 'No meaningful volume goes back and forth between the same wallets.');
  if (share !== null) {
    const s = Math.round(share * 100); const i = from(share, [0.7, 0.45, 0.2]);
    if (i >= 0) add('bots', 'share', i < 2 ? 'fail' : 'warn', `About ${s}% of trades look automated`, `${bots.length} of ${top.length} wallets behave like bots.`, [0.5, 0.3, 0.12][i]);
    else add('bots', 'share', 'pass', 'Automated trades', `About ${s}% of the last ${n} trades look automated.`);
    if (n >= 50 && n / top.length > 8) add('bots', 'few', 'fail', `Only ${top.length} wallets trade`, `They made the last ${n} trades.`, 0.4);
  }

  const identical = [...group(list.filter((t) => t.usd >= 1), (t) => t.usd.toFixed(2))].filter(([, l]) => l.length >= 3).map(([usd, l]) => ({ usd: Number(usd), n: l.length, wallets: new Set(l.map((t) => t.wallet)).size })).sort((a, b) => b.n - a.n);
  { const x = identical[0]; const i = x ? from(x.n, [15, 8, 4]) : -1;
    if (i >= 0) add('trades', 'identical', STATUS[i], `${x.n} trades of exactly ${money(x.usd)}`, `${known ? `Made by ${x.wallets} wallet(s). ` : ''}${['Very likely automated.', 'Highly suspicious automated trading.', 'Possible bot activity.'][i]}`, [0.67, 0.4, 0.2][i], { critical: i === 0, ...(x.n >= 5 ? { detect: 'wash' } : {}) });
    else add('trades', 'identical', 'pass', 'Identical trade sizes', x ? `${x.n} at most. Normal.` : 'None found.'); }

  const clusters = [...group(list, (t) => (estimated && t.block ? `b${t.block}` : Math.floor(t.t / 1000)))].filter(([, l]) => l.length >= 3).map(([, l]) => ({ at: l[0].t, n: l.length, wallets: new Set(l.map((t) => t.wallet)).size, buys: l.filter((t) => t.kind === 'buy').length })).sort((a, b) => b.n - a.n);
  { const x = clusters[0]; const i = x ? from(x.n, [10, 5, 3]) : -1; const pace = n / Math.max(1, (list[n - 1].t - list[0].t) / 1000);
    if (i >= 0) add('trades', 'cluster', STATUS[i], `${x.n} trades in the same second`, `${x.buys} buys${known ? ` by ${x.wallets} wallet(s)` : ''}. ${i === 0 ? 'Sniper bot activity.' : 'Automated trading.'}${pace > 1 ? ` This market averages ${pace.toFixed(1)} trades per second.` : ''}`, [0.53, 0.27, 0.13][i], { critical: i === 0 });
    else add('trades', 'cluster', 'pass', 'Same-second trades', 'None found.'); }

  let streak = 0; let run = 0; for (const t of list) { run = t.kind === 'buy' ? run + 1 : 0; streak = Math.max(streak, run); }
  { const i = from(streak, [50, 30, 15]);
    if (i >= 0) add('trades', 'streak', STATUS[i], `${streak} buys in a row`, ['No sells at all in between: an extreme coordinated pump.', 'An extended coordinated pump.', 'An extended pump sequence.'][i], [0.53, 0.33, 0.2][i], { critical: i === 0 });
    else add('trades', 'streak', 'pass', 'Buy streak', `${streak} in a row at most.`); }
  const last = list.slice(-50); if (last.length >= 20 && last.every((t) => t.kind === 'buy')) add('trades', 'onlybuys', 'fail', 'The latest trades are all buys', `${last.length} trades without a single sell: a pump in progress or bot accumulation.`, 0.2);

  const avgBuy = estimated ? null : avg(buys.map((t) => t.usd)); const avgSell = estimated ? null : avg(sells.map((t) => t.usd)); const skip = (id, title) => add('trades', id, 'unknown', title, 'Historic trade values are unavailable.');
  if (estimated) skip('selloff', 'Sell size vs buy size'); else if (!buys.length || sells.length <= 3) add('trades', 'selloff', 'pass', 'Sell size vs buy size', 'Too few sells to show a pattern.');
  else { const x = avgSell / Math.max(avgBuy, 0.01); const i = over(x, [10, 5, 3]);
    if (i >= 0) add('trades', 'selloff', STATUS[i], `Sells are ${x.toFixed(0)}x larger than buys`, `Average sell ${money(avgSell)}, average buy ${money(avgBuy)}. ${i === 0 ? 'Insiders are dumping large positions into small buys.' : 'Large holders appear to be selling.'}`, [0.4, 0.27, 0.05][i], { critical: i === 0, ...(i < 2 && avgSell > 100 ? { detect: 'pumpdump' } : {}) });
    else add('trades', 'selloff', 'pass', 'Sell size vs buy size', `Average sell ${money(avgSell)}, average buy ${money(avgBuy)}.`); }
  const whales = estimated ? null : list.filter((t) => t.usd > 500 && t.usd > (avgBuy || 1) * 10).length;
  if (!estimated) add('trades', 'whales', whales > 5 ? 'warn' : 'pass', whales > 5 ? `${whales} whale trades` : 'Whale trades', whales ? `${whales} trades over $500 and 10x the average buy.` : 'None among the latest trades.', whales > 5 ? 0.05 : 0);
  const micro = estimated ? null : list.filter((t) => t.usd > 0 && t.usd < 1).length;
  if (estimated) skip('micro', 'Micro-trade spam'); else if (micro > n * 0.5) add('trades', 'micro', 'warn', `${Math.round((micro / n) * 100)}% of trades are under $1`, 'Spam that inflates the transaction count.', 0.13, { detect: 'wash' }); else add('trades', 'micro', 'pass', 'Micro-trade spam', `${micro} of ${n} trades under $1.`);
  const round = list.filter((t) => t.usd >= 10 && (Math.abs(t.usd - Math.round(t.usd)) < 0.0005 || Math.abs(t.usd - Math.round(t.usd / 5) * 5) < 0.02)).length;
  if (estimated) skip('round', 'Round amounts'); else if (n > 20 && round > n * 0.4) add('trades', 'round', 'warn', `${Math.round((round / n) * 100)}% of trades are round amounts`, 'Scripts often use fixed amounts.', 0.13); else add('trades', 'round', 'pass', 'Round amounts', 'Normal distribution.');
  const cv = spread(list.map((t) => t.usd).filter((x) => x > 0));
  if (n <= 20) add('trades', 'uniform', 'unknown', 'Trade size variety', 'Too few trades.');
  else if (cv < 0.3) add('trades', 'uniform', 'fail', 'Trade sizes are too uniform', `Variation ${cv.toFixed(2)}. A normal market is above 0.5.`, 0.25);
  else add('trades', 'uniform', 'pass', 'Trade size variety', `Variation ${cv.toFixed(2)}. Looks natural.`);
  const sandwich = known && list.some((t) => t.block) ? sandwiches(list) : null;
  if (!sandwich) add('trades', 'sandwich', 'unknown', 'Sandwich attacks', 'Block data unavailable.');
  else if (sandwich.count >= 2) add('trades', 'sandwich', 'warn', `${sandwich.count} likely sandwich attacks`, `${sandwich.wallets} wallet(s) bought and sold around other buyers in the same block. Use low slippage.`, 0.13);
  else add('trades', 'sandwich', 'pass', 'Sandwich attacks', 'None seen in the latest trades.');

  const hard = checks.filter((c) => c.critical).length; const lots = checks.filter((c) => c.status === 'fail' || c.status === 'critical').length; const pct = share ?? 0;
  const level = n < 10 && !counted.length ? 'unknown' : hard || lots >= 3 || pct >= 0.7 ? 'high' : lots || pct >= 0.45 ? 'elevated' : pct >= 0.2 || worst > 3 ? 'some' : 'low';
  return result({ wallets: known ? top.length : null, share, level, top: top.slice(0, 10), identical: identical.slice(0, 6), clusters: clusters.slice(0, 6), whales, micro, streak, avgBuy, avgSell, sandwich, buys: buys.length, sells: sells.length, roundTrip });
}
