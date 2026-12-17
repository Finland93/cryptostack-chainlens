/** Ten known scam patterns, each read from finished checks so the pattern view can never contradict the checks. */
const P = [
  ['honeypot', 'Sell restriction', 'You can buy but not sell.', ['sell', 'sellAll', 'selective', 'sellTax', 'nosells', 'cross']],
  ['liquidity', 'Unprotected liquidity', 'The pool can be emptied.', ['lock', 'locker', 'pull', 'amount', 'lpcreator']],
  ['pumpdump', 'Pump and dump', 'Fast rise, then large holders sell.', ['crash', 'pumpdump', 'pump', 'selloff', 'decline', 'dump']],
  ['wash', 'Artificial volume', 'Bots make the token look popular.', ['ratio', 'sellratio', 'turnover', 'wash', 'share', 'few', 'organic', 'identical', 'cluster', 'uniform', 'micro']],
  ['insiders', 'Supply concentration', 'A few wallets control the price.', ['top1', 'top5', 'top10', 'twins', 'clusters', 'insiders', 'insiderWallets', 'snipers', 'holding', 'burntrick']],
  ['serial', 'Serial scammer', 'The creator has done this before.', ['rugs', 'honeypots', 'linked', 'reports', 'history', 'deadrate', 'rugged', 'clone']],
  ['powers', 'Dangerous owner powers', 'The rules can change after you buy.', ['mint', 'freeze', 'changeBalance', 'balance', 'pause', 'blacklist', 'tax', 'personalTax', 'hiddenOwner', 'takeBack', 'proxy', 'hook', 'selfdestruct', 'approval']],
  ['drain', 'Gradual liquidity drain', 'The pool shrinks while the price slides.', ['drain']],
  ['mev', 'Sandwich risk', 'Bots trade around your order.', ['sandwich', 'thin', 'singlepool']],
  ['copycat', 'Copycat or no presence', 'Imitates another token or has no project behind it.', ['copycat', 'samename', 'fake', 'airdrop', 'presence', 'metadata']],
];
export function scamPatterns(checks) {
  return P.map(([id, name, about, ids]) => {
    const mine = checks.filter((c) => ids.includes(c.id) || c.detect === id); const bad = mine.filter((c) => c.status === 'fail' || c.status === 'critical' || (c.detect === id && c.status === 'warn')); const signs = mine.filter((c) => c.status === 'warn' && !bad.includes(c));
    const scored = mine.filter((c) => c.status !== 'info');
    const status = bad.length ? 'detected' : signs.length ? 'signs' : scored.length && scored.every((c) => c.status === 'unknown') ? 'unknown' : 'clear';
    // How sure we are: independent findings, or one finding that several sources confirm.
    const proof = bad.reduce((s, c) => s + Math.max(1, c.status === 'critical' && c.source ? c.source.split(', ').length : 1), 0);
    return { id, name, about, status, confidence: status === 'detected' ? (proof >= 2 ? 'high' : 'medium') : status === 'signs' ? 'low' : null, evidence: [...bad, ...signs].map((c) => c.title) };
  });
}

/** One paragraph in plain words, as in ChainLens 4. */
export function narrative({ score, level, patterns, age, creator, unknownBots, botSigns }) {
  const on = (id) => patterns.find((p) => p.id === id)?.status === 'detected'; const found = patterns.filter((p) => p.status === 'detected'); const say = [];
  if (age !== null && age < 864e5) say.push(age < 36e5 ? `was created ${Math.max(1, Math.floor(age / 6e4))} minutes ago` : `was created ${Math.floor(age / 36e5)} hours ago`);
  if (creator?.others.length > 5) say.push(`comes from a wallet with ${creator.others.length} other tokens, ${creator.dead} of them without liquidity`); else if (creator?.reports?.length || creator?.flags.length) say.push('comes from a wallet that has been flagged');
  for (const [id, text] of [['honeypot', 'appears to restrict selling'], ['wash', 'shows heavy bot trading and signs of inflated volume'], ['liquidity', 'has liquidity that can be withdrawn'], ['insiders', 'has its supply concentrated in a few wallets'], ['pumpdump', 'shows a rapid rise followed by selling'], ['powers', 'gives its owner powers that can be used against holders']]) if (on(id)) say.push(text);
  // Milder bot signs do not raise a pattern, but the summary must not read as if nothing was found.
  if (botSigns && !on('wash')) say.push('shows signs of bot trading');
  const tail = level === 'unknown' ? 'Too little data was available to judge it.' : score < 15 ? 'Several critical risk factors were found. We strongly advise against interacting with it.' : score < 35 ? 'Significant risk indicators were found. Extreme caution is advised.' : score < 65 ? 'Research it thoroughly before considering anything.' : 'Read the detailed findings before you decide.';
  const bots = unknownBots ? ' Trade data was unavailable, so bot activity could not be fully checked.' : '';
  if (say.length) return `This token ${say.length > 1 ? `${say.slice(0, -1).join(', ')} and ${say[say.length - 1]}` : say[0]}. ${tail}${bots}`;
  if (found.length) return `${found.length} area(s) of concern: ${found.map((p) => p.name.toLowerCase()).join(', ')}. ${tail}${bots}`;
  return `${level === 'unknown' ? tail : score >= 85 ? 'No common risk pattern was found in any source. No tool can guarantee safety, so do your own research.' : 'No clear risk pattern was found, but some details raised minor concerns.'}${bots}`;
}
