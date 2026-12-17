/**
 * Network layer with fail-safes:
 *  - hard timeout on every call
 *  - one retry on 429/5xx, honouring Retry-After
 *  - circuit breaker: a host that keeps failing is skipped for a while instead of slowing every scan
 *  - firstOf(): ordered fallback between independent sources
 *  - full log, so the UI can show exactly what answered and what did not
 * A failure is always reported as `null`, never as an empty "all clear".
 */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const breakers = new Map();
const OPEN_AFTER = 3;
const OPEN_MS = 60_000;

export class Net {
  constructor({ fetch: f, timeout = 10_000, log = [] } = {}) {
    this.fetch = f || globalThis.fetch.bind(globalThis);
    this.timeout = timeout;
    this.log = log;
  }

  note(source, ok, ms, note) { this.log.push({ source, ok, ms: Math.round(ms), note }); }

  async json(source, url, { method = 'GET', body, headers, timeout = this.timeout, retries = 1, quiet = false, notFound = null } = {}) {
    const host = new URL(url).host;
    const br = breakers.get(host);
    if (br && br.until > Date.now()) { if (!quiet) this.note(source, false, 0, 'skipped: source is down'); return null; }
    const t0 = Date.now();
    let note = 'failed';
    for (let i = 0; i <= retries; i++) {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), timeout);
      try {
        const res = await this.fetch(url, { method, body, headers, signal: ctl.signal });
        if (res.status === 429 || res.status >= 500) {
          note = `HTTP ${res.status}`;
          if (i < retries) { await sleep(Math.min(4000, (Number(res.headers.get('retry-after')) || 1) * 1000)); continue; }
          break;
        }
        // 4xx means the source is alive but has nothing for us: do not trip the breaker.
        breakers.delete(host);
        // notFound lets a caller tell "the source says it has no such entry" from "the source failed".
        if (!res.ok) { const known = res.status === 404 && notFound !== null; if (!quiet) this.note(source, known, Date.now() - t0, known ? 'no entry' : `HTTP ${res.status}`); return known ? notFound : null; }
        const data = await res.json();
        if (!quiet) this.note(source, true, Date.now() - t0, 'OK');
        return data;
      } catch (e) {
        note = e.name === 'AbortError' ? 'timeout' : 'unreachable';
        if (note === 'timeout') break;
      } finally { clearTimeout(timer); }
    }
    const fails = (breakers.get(host)?.fails || 0) + 1;
    breakers.set(host, { fails, until: fails >= OPEN_AFTER ? Date.now() + OPEN_MS : 0 });
    if (!quiet) this.note(source, false, Date.now() - t0, note);
    return null;
  }

  /** Try independent providers in order; return the first non-null result. */
  async firstOf(providers) {
    for (const p of providers) {
      try { const r = await p(); if (r !== null && r !== undefined) return r; } catch { /* next source */ }
    }
    return null;
  }
}

export const resetBreakers = () => breakers.clear();
export { sleep };
