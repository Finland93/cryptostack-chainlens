/** Ten known scam patterns, each read from finished checks so the pattern view can never contradict the checks. */
const P = [
  ['honeypot', 'Sell restriction', 'You can buy but not sell.', ['sell', 'sellAll', 'selective', 'sellTax', 'nosells']],
  ['liquidity', 'Unprotected liquidity', 'The pool can be emptied.', ['lock', 'pull', 'amount']],
  ['pumpdump', 'Pump and dump', 'Fast rise, then large holders sell.', ['crash', 'selloff', 'decline', 'dump']],
  ['wash', 'Artificial volume', 'Bots make the token look popular.', ['ratio', 'turnover', 'wash', 'share', 'few', 'identical', 'uniform', 'micro']],
  ['insiders', 'Supply concentration', 'A few wallets control the price.', ['top1', 'top10', 'twins', 'insiders', 'snipers', 'holding']],
  ['serial', 'Serial scammer', 'The creator has done this before.', ['rugs', 'honeypots', 'linked', 'reports', 'history', 'rugged', 'clone']],
  ['powers', 'Dangerous owner powers', 'The rules can change after you buy.', ['mint', 'freeze', 'changeBalance', 'balance', 'pause', 'blacklist', 'tax', 'personalTax', 'hiddenOwner', 'takeBack', 'proxy', 'hook', 'selfdestruct', 'approval']],
  ['drain', 'Gradual liquidity drain', 'The pool shrinks while the price slides.', ['drain']],
  ['mev', 'Sandwich risk', 'Bots trade around your order.', ['sandwich', 'thin']],
  ['copycat', 'Copycat or no presence', 'Imitates another token or has no project behind it.', ['copycat', 'fake', 'airdrop', 'presence', 'links', 'metadata']],
];
export function scamPatterns(checks) {
  return P.map(([id, name, about, ids]) => {
    const mine = checks.filter((c) => ids.includes(c.id)); const bad = mine.filter((c) => c.status === 'fail' || c.status === 'critical'); const signs = mine.filter((c) => c.status === 'warn');
    const scored = mine.filter((c) => c.status !== 'info');
    const status = bad.length ? 'detected' : signs.length ? 'signs' : scored.length && scored.every((c) => c.status === 'unknown') ? 'unknown' : 'clear';
    return { id, name, about, status, evidence: [...bad, ...signs].map((c) => c.title) };
  });
}
