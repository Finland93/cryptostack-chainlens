/** Minimal EVM toolkit: keccak-256, ABI helpers, CREATE address derivation and an RPC client with failover. */
const MASK = (1n << 64n) - 1n;
const RC = [];
{
  let r = 1;
  for (let i = 0; i < 24; i++) {
    let c = 0n;
    for (let j = 0; j < 7; j++) { if (r & 1) c |= 1n << BigInt((1 << j) - 1); r = (r << 1) ^ ((r >> 7) * 0x171); }
    RC.push(c);
  }
}
const rol = (x, n) => (n ? ((x << BigInt(n)) | (x >> BigInt(64 - n))) & MASK : x);

export const hexToBytes = (h) => { h = h.replace(/^0x/, ''); const o = new Uint8Array(h.length >> 1); for (let i = 0; i < o.length; i++) o[i] = parseInt(h.substr(i * 2, 2), 16); return o; };
export const bytesToHex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export function keccak256(input) {
  const b = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const R = 136; const s = new Array(25).fill(0n);
  const p = new Uint8Array(Math.ceil((b.length + 1) / R) * R); p.set(b); p[b.length] ^= 1; p[p.length - 1] ^= 128;
  const dv = new DataView(p.buffer);
  for (let o = 0; o < p.length; o += R) {
    for (let i = 0; i < 17; i++) s[i] ^= dv.getBigUint64(o + i * 8, true);
    for (let q = 0; q < 24; q++) {
      const C = [0, 1, 2, 3, 4].map((x) => s[x] ^ s[x + 5] ^ s[x + 10] ^ s[x + 15] ^ s[x + 20]);
      for (let x = 0; x < 5; x++) { const d = C[(x + 4) % 5] ^ rol(C[(x + 1) % 5], 1); for (let y = 0; y < 25; y += 5) s[x + y] ^= d; }
      let x = 1; let y = 0; let t = s[1];
      for (let i = 0; i < 24; i++) { [x, y] = [y, (2 * x + 3 * y) % 5]; const u = s[x + 5 * y]; s[x + 5 * y] = rol(t, ((i + 1) * (i + 2) / 2) % 64); t = u; }
      for (let k = 0; k < 25; k += 5) { const row = s.slice(k, k + 5); for (let j = 0; j < 5; j++) s[k + j] = row[j] ^ (~row[(j + 1) % 5] & MASK & row[(j + 2) % 5]); }
      s[0] ^= RC[q];
    }
  }
  const out = new Uint8Array(32); const od = new DataView(out.buffer);
  for (let i = 0; i < 4; i++) od.setBigUint64(i * 8, s[i], true);
  return bytesToHex(out);
}

export const selector = (sig) => keccak256(sig).slice(0, 8);
export const topic = (sig) => '0x' + keccak256(sig);
export const word = (v) => (typeof v === 'string' ? v.replace(/^0x/, '').toLowerCase() : BigInt(v).toString(16)).padStart(64, '0');
export const topicAddr = (a) => '0x' + word(a);
export const addrFromWord = (w) => '0x' + w.replace(/^0x/, '').slice(-40).toLowerCase();
export const hex = (n) => '0x' + n.toString(16);

/** Address of the contract an EOA creates at a given nonce. */
export function createAddress(from, nonce) {
  let n;
  if (nonce === 0) n = Uint8Array.of(0x80);
  else { let h = nonce.toString(16); if (h.length % 2) h = '0' + h; const b = hexToBytes(h); n = b.length === 1 && b[0] < 128 ? b : Uint8Array.of(0x80 + b.length, ...b); }
  const body = Uint8Array.of(0x94, ...hexToBytes(from), ...n);
  return '0x' + keccak256(Uint8Array.of(0xc0 + body.length, ...body)).slice(24);
}

export function decodeString(h) {
  if (!h || h === '0x') return '';
  const d = h.slice(2);
  try {
    if (d.length === 64) return new TextDecoder().decode(hexToBytes(d)).replace(/\0+$/, '');
    const off = Number(BigInt('0x' + d.slice(0, 64))) * 2; const len = Number(BigInt('0x' + d.slice(off, off + 64)));
    return new TextDecoder().decode(hexToBytes(d.slice(off + 64, off + 64 + len * 2)));
  } catch { return ''; }
}

export class Rpc {
  constructor(net, chain) { this.net = net; this.urls = chain.rpc; this.name = chain.name; this.good = 0; this.answered = new Set(); }

  /**
   * @returns {{result?: any, reverted?: boolean, message?: string} | null} null = no endpoint could answer.
   * A revert is an answer, not an outage, so it never triggers failover.
   */
  async raw(method, params, { accept } = {}) {
    let last = null;
    for (let i = 0; i < this.urls.length; i++) {
      const k = (this.good + i) % this.urls.length;
      const url = this.urls[k];
      const r = await this.net.json('RPC', url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), quiet: true, retries: 1 });
      if (!r) continue;
      if ('result' in r && (accept ? accept(r.result) : true)) { this.good = k; this.answered.add(new URL(url).host); return { result: r.result }; }
      const msg = String(r.error?.message || '');
      if (method === 'eth_call' && (r.error?.code === 3 || /revert|invalid opcode|out of gas|stack underflow/i.test(msg))) { this.good = k; return { reverted: true, message: msg }; }
      last = { message: msg };
    }
    return last && last.message ? { error: last.message } : null;
  }

  async get(method, params, opt) { const r = await this.raw(method, params, opt); return r && 'result' in r ? r.result : null; }
  call(to, data, from) { return this.get('eth_call', [{ to, data, ...(from ? { from } : {}) }, 'latest']); }
  async blockNumber() { const r = await this.get('eth_blockNumber', []); return r ? parseInt(r, 16) : null; }
  async code(a) { return this.get('eth_getCode', [a, 'latest']); }

  /** Many calls at once. Falls back to parallel singles when an endpoint rejects batches. Missing answers are null. */
  async batch(calls, size = 40) {
    const out = new Array(calls.length).fill(null);
    for (let i = 0; i < calls.length; i += size) {
      const part = calls.slice(i, i + size);
      const body = JSON.stringify(part.map(([method, params], j) => ({ jsonrpc: '2.0', id: j, method, params })));
      let done = false;
      for (let u = 0; u < this.urls.length && !done; u++) {
        const r = await this.net.json('RPC', this.urls[(this.good + u) % this.urls.length], { method: 'POST', headers: { 'content-type': 'application/json' }, body, quiet: true });
        if (Array.isArray(r) && r.some((x) => 'result' in x)) { r.forEach((x) => { if (x && 'result' in x && part[x.id]) out[i + x.id] = x.result; }); done = true; }
      }
      if (!done) for (let j = 0; j < part.length; j += 5) await Promise.all(part.slice(j, j + 5).map(async ([m, p], k) => { out[i + j + k] = await this.get(m, p); }));
    }
    return out;
  }

  /** getLogs that halves the range when a provider refuses it. Returns null when the range could not be read. */
  async logs(filter, from, to, minSpan = 500) {
    const r = await this.raw('eth_getLogs', [{ ...filter, fromBlock: hex(Math.max(0, from)), toBlock: hex(to) }]);
    if (r && 'result' in r) return r.result || [];
    if (!r || to - from <= minSpan) return null;
    const mid = Math.floor((from + to) / 2);
    const a = await this.logs(filter, from, mid, Math.max(minSpan, Math.floor((to - from) / 8)));
    if (a === null) return null;
    const b = await this.logs(filter, mid + 1, to, Math.max(minSpan, Math.floor((to - from) / 8)));
    return b === null ? null : a.concat(b);
  }

  /** Estimate the block at a timestamp (seconds) by interpolation. */
  async blockAt(ts) {
    const latest = await this.get('eth_getBlockByNumber', ['latest', false]);
    if (!latest) return null;
    let hi = { n: parseInt(latest.number, 16), t: parseInt(latest.timestamp, 16) };
    if (ts >= hi.t) return hi.n;
    const at = async (n) => { const b = await this.get('eth_getBlockByNumber', [hex(n), false], { accept: Boolean }); return b ? { n, t: parseInt(b.timestamp, 16) } : null; };
    let lo = await at(Math.max(1, hi.n - 5000));
    if (!lo) return null;
    for (let i = 0; i < 7; i++) {
      const rate = (hi.t - lo.t) / Math.max(1, hi.n - lo.n) || 1;
      const guess = Math.max(1, Math.round(lo.n + (ts - lo.t) / rate));
      const g = await at(Math.min(guess, hi.n));
      if (!g) return null;
      if (Math.abs(g.t - ts) < 120) return g.n;
      if (g.t > ts) { if (g.n >= lo.n) hi = g; else { hi = lo.n < hi.n ? lo : hi; lo = g; } } else lo = g;
      if (lo.n > hi.n) [lo, hi] = [hi, lo];
    }
    return lo.n;
  }
}
