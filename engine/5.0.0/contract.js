/** Independent on-chain contract inspection: reads the bytecode itself, so it works for unverified contracts and new chains. */
import { selector, hexToBytes, bytesToHex, keccak256, addrFromWord } from './evm.js';
import { isDead } from './chains.js';

const GROUPS = {
  mint: ['mint(address,uint256)', 'mint(uint256)', 'mintTo(address,uint256)', 'ownerMint(uint256)', 'issue(uint256)'],
  blacklist: ['blacklist(address)', 'blacklistAddress(address,bool)', 'addToBlacklist(address)', 'setBlacklist(address,bool)', 'setBots(address[])', 'addBots(address[])', 'setBot(address,bool)', 'blockBots(address[])', 'addBlackList(address)', 'isBlacklisted(address)', 'blacklistAccount(address,bool)', 'setIsBot(address,bool)', 'bots(address)'],
  pause: ['pause()', 'setTradingEnabled(bool)', 'setTrading(bool)', 'tradingStatus(bool)', 'pauseTrading()', 'disableTrading()'],
  tax: ['setTax(uint256,uint256)', 'setFees(uint256,uint256)', 'setTaxes(uint256,uint256)', 'updateFees(uint256,uint256)', 'setBuyFee(uint256)', 'setSellFee(uint256)', 'setSellTax(uint256)', 'setBuyTax(uint256)', 'setFee(uint256)', 'setTaxFeePercent(uint256)', 'updateSellFees(uint256,uint256,uint256)', 'updateBuyFees(uint256,uint256,uint256)'],
  limits: ['setMaxTxAmount(uint256)', 'setMaxTxPercent(uint256)', 'setMaxWalletSize(uint256)', 'updateMaxTxnAmount(uint256)', 'removeLimits()', 'setMaxTx(uint256)'],
  upgrade: ['upgradeTo(address)', 'upgradeToAndCall(address,bytes)'],
};
const LOOKUP = new Map();
for (const [g, sigs] of Object.entries(GROUPS)) for (const s of sigs) LOOKUP.set(selector(s), { group: g, sig: s });
const SEL = { owner: '0x' + selector('owner()'), getOwner: '0x' + selector('getOwner()') };
const IMPL_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

/** Function selectors pushed by the dispatcher, walking real opcode boundaries. */
export function selectorsOf(code) {
  const b = hexToBytes(stripMetadata(code)); const found = new Set();
  for (let i = 0; i < b.length; i++) {
    const op = b[i];
    if (op >= 0x60 && op <= 0x7f) { const n = op - 0x5f; if (n === 4) found.add(bytesToHex(b.slice(i + 1, i + 5))); i += n; }
  }
  return found;
}
/** Drop the trailing CBOR metadata so identical logic always has an identical fingerprint. */
export function stripMetadata(code) {
  const c = code.replace(/^0x/, ''); const len = parseInt(c.slice(-4), 16) * 2 + 4;
  return len > 8 && len < 400 && len < c.length && /^a[1-4]/.test(c.slice(-len)) ? c.slice(0, -len) : c;
}
export const fingerprint = (code) => keccak256(hexToBytes(stripMetadata(code))).slice(0, 24);

export async function inspectContract(rpc, address) {
  const code = await rpc.code(address);
  if (code === null) return null;
  if (code === '0x') return { exists: false };
  const out = { exists: true, proxy: null, implementation: null, owner: undefined, renounced: null, functions: {}, fingerprint: null };
  let body = code;
  const clone = code.match(/363d3d373d3d3d363d73([0-9a-f]{40})5af4/i);
  if (clone) { out.proxy = 'clone'; out.implementation = '0x' + clone[1]; } else {
    const slot = await rpc.get('eth_getStorageAt', [address, IMPL_SLOT, 'latest']);
    if (slot && !/^0x0*$/.test(slot)) { out.proxy = 'upgradeable'; out.implementation = addrFromWord(slot); }
  }
  if (out.implementation) { const c = await rpc.code(out.implementation); if (c && c !== '0x') body = c; }
  out.fingerprint = fingerprint(body);
  for (const s of selectorsOf(body)) { const f = LOOKUP.get(s); if (f) (out.functions[f.group] ||= []).push(f.sig); }
  let answered = false;
  for (const s of [SEL.owner, SEL.getOwner]) {
    const r = await rpc.raw('eth_call', [{ to: address, data: s }, 'latest']);
    if (r && !r.error) answered = true;
    if (r?.result && r.result.length === 66) { out.owner = addrFromWord(r.result); break; }
  }
  if (answered) { out.owner ??= null; out.renounced = out.owner === null ? null : isDead(out.owner); }
  return out;
}
