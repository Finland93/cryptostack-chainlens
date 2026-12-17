/**
 * Who really launched this token?
 *
 * Security APIs usually report the contract that created the token. For launchpad tokens that is a shared factory,
 * so the person behind the launch stays invisible. We resolve the wallet that SIGNED the launch transaction instead.
 */
import { topic, topicAddr, word, createAddress, hex, decodeString, addrFromWord } from './evm.js';
import { goplusAddress, dexTokens, dexSearch, walletKey, same } from './sources.js';

export const T = {
  transfer: topic('Transfer(address,address,uint256)'),
  burnV2: topic('Burn(address,uint256,uint256,address)'),
  burnV3: topic('Burn(address,int24,int24,uint128,uint256,uint256)'),
  mintV3: topic('Mint(address,address,int24,int24,uint128,uint256,uint256)'),
  modifyV4: topic('ModifyLiquidity(bytes32,address,int24,int24,int256,bytes32)'),
  sync: topic('Sync(uint112,uint112)'),
};
const ZERO = topicAddr('0x' + '0'.repeat(40));
const ENTRYPOINTS = new Set(['0x5ff137d4b0fdcd49dca30c7cf57e578a026d2789', '0x0000000071727de22e5e9d8baf0edac6f37da032', '0x4337084d9e255ff0702461cf8895ce9e3b5ff108']);

async function fromTx(rpc, tx, method) {
  const t = tx && await rpc.get('eth_getTransactionByHash', [tx], { accept: Boolean });
  if (!t?.from) return null;
  const relayed = ENTRYPOINTS.has((t.to || '').toLowerCase());
  return { address: t.from.toLowerCase(), tx, block: parseInt(t.blockNumber, 16), direct: !t.to, via: t.to ? t.to.toLowerCase() : null, confidence: relayed ? 'low' : 'high', method };
}

/** Earliest mint transfer, searched backwards from the moment the first pool appeared. */
async function firstMint(rpc, token, pairCreatedAt) {
  if (!pairCreatedAt) return null;
  const at = await rpc.blockAt(Math.floor(pairCreatedAt / 1000) + 60);
  if (!at) return null;
  let to = at; let span = 2000; let hit = null;
  for (let i = 0; i < 7 && to > 0; i++) {
    const logs = await rpc.logs({ address: token, topics: [T.transfer, ZERO] }, to - span, to, 400);
    if (logs === null) break;
    if (logs.length) hit = logs[0];
    else if (hit) break;
    to = to - span - 1; span *= 3;
  }
  return hit;
}

export async function findLauncher({ net, rpc, chain, token, goplus, source, pairCreatedAt }) {
  const viaExplorer = async () => {
    if (!chain.blockscout) return null;
    const r = await net.json('Blockscout', `${chain.blockscout}/api/v2/addresses/${token}`);
    return r?.creation_transaction_hash ? fromTx(rpc, r.creation_transaction_hash, 'explorer') : null;
  };
  const viaSourcify = () => (source?.tx ? fromTx(rpc, source.tx, 'Sourcify') : null);
  const viaMint = async () => { const l = await firstMint(rpc, token, pairCreatedAt); return l ? fromTx(rpc, l.transactionHash, 'first mint') : null; };
  let r = await net.firstOf([viaExplorer, viaSourcify]);
  let creatorIsWallet = null;
  if (!r && goplus?.creator) { const c = await rpc.code(goplus.creator); creatorIsWallet = c === null ? null : c === '0x' || /^0xef0100/i.test(c); }
  if (!r && creatorIsWallet) r = { address: goplus.creator.toLowerCase(), tx: null, block: null, direct: true, via: null, confidence: 'high', method: 'GoPlus' };
  if (!r) { r = await viaMint(); if (r && creatorIsWallet === false && r.confidence === 'high') r.confidence = 'medium'; }
  if (!r) return goplus?.creator && creatorIsWallet === false ? { address: null, factory: goplus.creator.toLowerCase(), confidence: 'none', method: 'factory only' } : null;
  return { ...r, factory: r.direct ? null : goplus?.creator && !same(goplus.creator, r.address) ? goplus.creator.toLowerCase() : r.via };
}

/** Contracts a wallet deployed itself: addresses are derived from its nonce, so no explorer or index is needed. */
async function directDeployments(rpc, wallet, skip, max = 160) {
  const n = await rpc.get('eth_getTransactionCount', [wallet, 'latest']);
  if (n === null) return null;
  const nonce = parseInt(n, 16); const list = [];
  for (let i = Math.max(0, nonce - max); i < nonce; i++) list.push(createAddress(wallet, i));
  const codes = await rpc.batch(list.map((a) => ['eth_getCode', [a, 'latest']]));
  const live = list.filter((a, i) => codes[i] && codes[i] !== '0x' && !same(a, skip));
  const sup = await rpc.batch(live.flatMap((a) => [['eth_call', [{ to: a, data: '0x18160ddd' }, 'latest']], ['eth_call', [{ to: a, data: '0x95d89b41' }, 'latest']], ['eth_call', [{ to: a, data: '0x313ce567' }, 'latest']]]));
  const tokens = live.map((address, i) => ({ address, symbol: decodeString(sup[i * 3 + 1]), ok: sup[i * 3]?.length === 66 && sup[i * 3 + 2]?.length === 66 })).filter((t) => t.ok && t.symbol);
  return { nonce, complete: nonce <= max && codes.every((c) => c !== null), tokens };
}

/** Everything we can prove about the wallet behind a launch. */
export async function profileCreator({ net, rpc, chain, key, token, launcher, registry, rug, jup, full = false }) {
  const wallet = launcher?.address || rug?.creator;
  if (!wallet) return null;
  const entry = registry?.wallets?.[walletKey(key, wallet)] || null;
  const [reports, direct] = await Promise.all([goplusAddress(net, chain, wallet), chain.family === 'evm' ? directDeployments(rpc, wallet, token) : null]);
  let others = chain.family === 'evm' ? (direct?.tokens || []) : (rug?.creatorTokens || []).filter((t) => t.address !== token);
  for (const t of entry?.tokens || []) if (!same(t.address, token) && !others.some((o) => same(o.address, t.address))) others.push(t);
  // v4's own lookup: pairs DexScreener connects to the wallet address.
  for (const p of (full && await dexSearch(net, wallet)) || []) if (p.chain === key && p.base?.address && !same(p.base.address, token) && !same(p.base.address, wallet) && !others.some((o) => same(o.address, p.base.address)) && others.length < 60) others.push({ address: p.base.address, symbol: p.base.symbol });
  const total = others.length;
  others = others.slice(-60);
  let priced = others.length === 0;
  for (let i = 0; i < others.length; i += 30) {
    const ps = await dexTokens(net, key, others.slice(i, i + 30).map((t) => t.address));
    if (!ps) continue;
    priced = true;
    for (const t of others.slice(i, i + 30)) {
      const mine = ps.filter((p) => same(p.base.address, t.address));
      t.liquidity = mine.reduce((s, p) => s + (p.liquidity || 0), 0); t.symbol ||= mine[0]?.base.symbol; t.traded = mine.length > 0;
    }
  }
  return {
    wallet, launcher, reports, flags: entry?.flags || [], launches: Math.max(total + 1, entry?.launches || 0, (same(jup?.dev, wallet) && jup.devMints) || 0), others, priced,
    historyKnown: chain.family === 'evm' ? !!direct?.complete && launcher?.direct === true || !!entry : !!rug?.creatorTokensKnown || !!entry,
    dead: others.filter((t) => t.traded && t.liquidity < 500).length,
  };
}

/** Share of its tokens the launcher received and has since sent away. */
export async function creatorPosition(rpc, token, launcher, supply) {
  if (!launcher?.address || !supply) return null;
  const b = await rpc.call(token, '0x70a08231' + word(launcher.address));
  if (!b || b === '0x') return null;
  return { heldPct: Number(BigInt(b) * 1_000_000n / supply) / 10_000 };
}

/**
 * Proof of a liquidity pull: removal events on the pool signed by the launcher.
 * @returns {{checked:boolean, removals:Array<{tx, block, share:number|null}>}|null}
 */
export async function liquidityRemovals(rpc, chain, pool, launcher, fromBlock, toBlock) {
  if (!launcher || !fromBlock) return null;
  const v4 = pool.length === 66;
  const logs = await rpc.logs(v4 ? { address: chain.v4, topics: [T.modifyV4, pool] } : { address: pool, topics: [[T.burnV2, T.burnV3, T.mintV3]] }, fromBlock, toBlock, 2000);
  if (!logs) return null;
  // Concentrated pools: follow the liquidity units in the pool, so each withdrawal can be compared with what was there just before it.
  let units = 0n; const real = [];
  for (const l of logs) {
    const word = (n) => BigInt('0x' + (l.data.slice(2 + n * 64, 66 + n * 64) || '0'));
    if (l.topics[0] === T.burnV2) { real.push({ l, share: null }); continue; }
    const delta = l.topics[0] === T.modifyV4 ? BigInt.asIntN(256, word(2)) : l.topics[0] === T.mintV3 ? word(1) : -word(0);
    // A total that does not add up means earlier events are missing: the share stays unknown.
    if (delta < 0n) real.push({ l, share: units >= -delta ? Number(-delta * 10000n / units) / 10000 : null }); // zero = fee collection
    units += delta;
  }
  const removals = [];
  for (const { l, share: part } of real.slice(-12)) {
    const tx = await rpc.get('eth_getTransactionByHash', [l.transactionHash], { accept: Boolean });
    if (!same(tx?.from, launcher)) continue;
    let share = part;
    if (l.topics[0] === T.burnV2) {
      const s = await rpc.logs({ address: pool, topics: [T.sync] }, parseInt(l.blockNumber, 16), parseInt(l.blockNumber, 16));
      const last = s?.filter((x) => x.transactionHash === l.transactionHash).pop();
      if (last) { const out0 = BigInt('0x' + l.data.slice(2, 66)); const left = BigInt('0x' + last.data.slice(2, 66)); if (out0 + left > 0n) share = Number(out0 * 10000n / (out0 + left)) / 10000; }
    }
    removals.push({ tx: l.transactionHash, block: parseInt(l.blockNumber, 16), share });
  }
  return { checked: true, removals };
}

/** Wallets that received tokens straight from the pool in the launch block and the few blocks after it. */
export async function launchSnipers(rpc, token, sender, launchBlock, supply, launcher) {
  if (!launchBlock || !supply) return null;
  const logs = await rpc.logs({ address: token, topics: [T.transfer, topicAddr(sender)] }, launchBlock, launchBlock + 3);
  if (!logs) return null;
  const got = new Map();
  for (const l of logs) { const a = addrFromWord(l.topics[2]); if (!same(a, sender)) got.set(a, (got.get(a) || 0n) + BigInt(l.data === '0x' ? 0 : l.data)); }
  const sum = [...got.values()].reduce((a, b) => a + b, 0n);
  return { wallets: got.size, pct: Number(sum * 10000n / supply) / 100, launcherBought: launcher ? got.has(launcher) : false };
}
export { hex };
