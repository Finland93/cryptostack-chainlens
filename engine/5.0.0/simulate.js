/**
 * Keyless buy/sell simulation that works on any EVM chain whose RPC supports eth_call state overrides.
 *
 * Inside a read-only eth_call we temporarily place a tiny probe program at the address of a REAL holder and let it
 * move that holder's tokens into the liquidity pool, exactly the token-side half of a DEX sell. The probe
 * measures how much the pool received, so it reveals blocked sells, blacklists and the actual sell tax.
 * Running it from the pool to a holder measures the buy side. Nothing is ever signed or broadcast.
 *
 * Limits: the router itself is not executed, so router-specific or v4-hook restrictions are not covered.
 */
import { word, selector } from './evm.js';

const push = (h) => (0x5f + h.length / 2).toString(16) + h;
const P = (n, size = 1) => push(n.toString(16).padStart(size * 2, '0'));
const mstore = (at) => P(at) + '52';
const load = (at) => P(at) + '35';                                  // CALLDATALOAD
const sel = (s) => push(selector(s)) + P(0xe0) + '1b' + mstore(0);      // selector at mem[0]
const arg = (i, v) => v + mstore(4 + 32 * i);
const staticcall = (inSize, out) => P(0x20) + P(out, 2) + P(inSize) + P(0) + load(0) + '5afa';
const call = (inSize, out) => P(0x20) + P(out, 2) + P(inSize) + P(0) + P(0) + load(0) + '5af1';
const ADDRESS = '30';
const out = (i) => 0x100 + 32 * i;
const balance = (i) => sel('balanceOf(address)') + arg(0, load(0x20)) + staticcall(0x24, out(i)) + '50';
const store = (i) => P(out(i), 2) + '52';
const ret = P(0xa0) + P(0x100, 2) + 'f3';

// calldata: token | recipient | amount    returns: ok | returnValue | returnSize | before | after
const TRANSFER = '0x' + balance(3) + sel('transfer(address,uint256)') + arg(0, load(0x20)) + arg(1, load(0x40)) + call(0x44, out(1)) + store(0) + '3d' + store(2) + balance(4) + ret;
const TRANSFER_FROM = '0x' + balance(3) + sel('approve(address,uint256)') + arg(0, ADDRESS) + arg(1, load(0x40)) + call(0x44, out(1)) + '50'
  + P(0) + P(out(1), 2) + '52'
  + sel('transferFrom(address,address,uint256)') + arg(0, ADDRESS) + arg(1, load(0x20)) + arg(2, load(0x40)) + call(0x64, out(1)) + store(0) + '3d' + store(2) + balance(4) + ret;

/** @returns {{ok:boolean, tax:number|null}|null} null = could not be tested */
async function move(rpc, code, token, from, to, amount) {
  const r = await rpc.raw('eth_call', [{ from, to: from, data: '0x' + word(token) + word(to) + word(amount), gas: '0x2dc6c0' }, 'latest', { [from]: { code } }]);
  if (!r || r.error || r.reverted || !r.result || r.result.length < 2 + 5 * 64) return null;
  const w = (i) => BigInt('0x' + r.result.slice(2 + i * 64, 2 + (i + 1) * 64));
  const ok = w(0) === 1n && (w(2) === 0n || w(1) === 1n);
  const got = w(4) - w(3);
  if (!ok) return { ok: false, tax: null };
  if (got <= 0n) return { ok: false, tax: 100 };
  // A contract may swap its own collected fees during the transfer, which can add tokens to the pool.
  const tax = got >= amount ? 0 : Number(((amount - got) * 1_000_000n) / amount) / 10_000;
  return { ok: true, tax };
}

const median = (a) => { const s = a.filter((x) => x !== null).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };

/**
 * @param holders ordinary wallets (the caller must leave out creator, owner, pools and lockers: they are often whitelisted)
 */
export async function simulateTrading(rpc, token, pool, holders) {
  const bal = await rpc.batch([...holders.map((h) => ['eth_call', [{ to: token, data: '0x70a08231' + word(h) }, 'latest']]), ['eth_call', [{ to: token, data: '0x70a08231' + word(pool) }, 'latest']]]);
  const big = (x) => { try { return x && x !== '0x' ? BigInt(x) : 0n; } catch { return 0n; } };
  const poolBal = big(bal.pop());
  if (poolBal === 0n) return null;
  const usable = holders.map((h, i) => ({ h, b: big(bal[i]) })).filter((x) => x.b > 1000n).slice(0, 5);
  if (!usable.length) return null;
  const sells = (await Promise.all(usable.map(async ({ h, b }) => {
    // At most 10% of the wallet and 0.1% of the pool, so anti-whale limits are not mistaken for a honeypot.
    let amount = b / 10n; const cap = poolBal / 1000n; if (cap > 0n && amount > cap) amount = cap; if (amount === 0n) amount = b;
    const [direct, router] = await Promise.all([move(rpc, TRANSFER, token, h, pool, amount), move(rpc, TRANSFER_FROM, token, h, pool, amount)]);
    if (!direct && !router) return null;
    return { wallet: h, direct, router, ok: !!(router?.ok || direct?.ok), tax: median([router?.tax ?? null, direct?.tax ?? null].filter((x) => x !== null)) };
  }))).filter(Boolean);
  if (!sells.length) return null;
  const buy = await move(rpc, TRANSFER, token, pool, usable[0].h, poolBal / 10000n || 1n);
  const failed = sells.filter((s) => !s.ok).length;
  return {
    tested: sells.length, failed, routerBlocked: sells.filter((s) => s.ok && s.router && !s.router.ok).length,
    sellTax: median(sells.filter((s) => s.ok).map((s) => s.tax)), buyTax: buy?.ok ? buy.tax : null, buyOk: buy ? buy.ok : null, sells,
  };
}
