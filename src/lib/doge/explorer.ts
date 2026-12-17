// Dogecoin data client. Everything goes through the server relay
// (src/routes/api/public/doge/proxy.ts), which talks only to our NowNodes
// full node + Blockbook indexer — no free-tier explorers anywhere in the
// path. Balances are in koinu (1 DOGE = 1e8 koinu).

export type AddrStats = {
  address: string;
  confirmed: number; // koinu (1 DOGE = 1e8)
  unconfirmed: number;
  txCount: number;
};

/** Server-side relay to the NowNodes node. */
async function relay<T>(body: Record<string, unknown>): Promise<T> {
  let r: Response;
  // The relay limits how fast one visitor may call it. When it says "slow
  // down" (429), wait as long as it asks and try again instead of failing.
  for (let attempt = 0; ; attempt++) {
    r = await fetch("/api/public/doge/proxy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (r.status !== 429 || attempt >= 8) break;
    const wait = Math.min(Math.max(Number(r.headers.get("Retry-After")) || 1, 1), 15);
    await new Promise((res) => setTimeout(res, wait * 1000 + Math.random() * 500));
  }
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(String(j?.error ?? `Relay failed (${r.status})`));
  return j as T;
}

export async function getAddressStats(address: string): Promise<AddrStats> {
  const j = await relay<{ confirmed: number; unconfirmed: number; txCount: number }>(
    { action: "addressStats", address },
  );
  return {
    address,
    confirmed: Number(j?.confirmed ?? 0),
    unconfirmed: Number(j?.unconfirmed ?? 0),
    txCount: Number(j?.txCount ?? 0),
  };
}

/** Balance lookup for scans: retried, and a failure is an error — never "empty". */
export async function getAddressStatsReliable(address: string): Promise<AddrStats> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await getAddressStats(address);
    } catch (e) {
      lastErr = e;
    }
    await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
  }
  throw new Error(
    `Couldn't check ${address.slice(0, 10)}… (${lastErr instanceof Error ? lastErr.message : String(lastErr)}). The scan stopped so no funds are skipped — please run it again.`,
  );
}

export function formatDoge(koinu: number): string {
  const sign = koinu < 0 ? "-" : "";
  const n = Math.abs(koinu);
  const whole = Math.floor(n / 1e8);
  const frac = (n % 1e8).toString().padStart(8, "0").replace(/0+$/, "");
  return frac ? `${sign}${whole}.${frac}` : `${sign}${whole}`;
}

export function explorerUrl(address: string): string {
  return `https://blockchair.com/dogecoin/address/${address}`;
}

// ---------------------------------------------------------------------------
// Spending support: UTXOs, raw parent transactions, and broadcast.
// ---------------------------------------------------------------------------

export type RawUtxo = {
  txid: string;
  vout: number;
  value: number; // koinu
  address: string;
  confirmations?: number;
  /** True only for fresh mining rewards — the only coins that must mature. */
  coinbase?: boolean;
};

/** Dogecoin requires mined coins to wait 240 blocks (~4h) before spending. */
export const MATURITY_CONFS = 240;

/** Current DOGE price in USD, via CoinMarketCap through the relay. */
export async function getDogePriceUsd(): Promise<number | null> {
  try {
    const j = await relay<{ price: number }>({ action: "price" });
    const p = Number(j?.price ?? 0);
    return Number.isFinite(p) && p > 0 ? p : null;
  } catch {
    return null;
  }
}

/** Recommended network fee in DOGE per kB, from the node's own estimator. */
export async function getFeeRateDogePerKb(): Promise<number | null> {
  try {
    const j = await relay<{ feerate: number }>({ action: "feeRate" });
    const f = Number(j?.feerate ?? 0);
    return Number.isFinite(f) && f > 0 ? f : null;
  } catch {
    return null;
  }
}

/** Unspent outputs for a single address, from the NowNodes indexer, with
 *  each coin double-checked against the full node's UTXO set so anything
 *  already spent (including spends still in the mempool) is dropped. */
export async function getUtxos(address: string): Promise<RawUtxo[]> {
  const j = await relay<{ utxos: Array<{ txid: string; vout: number; value: number; confirmations?: number }> }>(
    { action: "utxos", address },
  );
  const list: RawUtxo[] = (j?.utxos ?? []).map((u) => ({
    txid: u.txid,
    vout: u.vout,
    value: u.value,
    address,
    confirmations: u.confirmations,
  }));
  return await dropSpent(list);
}

/** Ask our full node which coins are truly still unspent (mempool included).
 *  Indexers can lag and list already-spent coins, which made broadcasts fail
 *  with "already spent". */
async function dropSpent(list: RawUtxo[]): Promise<RawUtxo[]> {
  if (list.length === 0) return list;
  const out: RawUtxo[] = [];
  for (let i = 0; i < list.length; i += 500) {
    const chunk = list.slice(i, i + 500);
    try {
      const j = await relay<{ results: Array<{ txid: string; vout: number; unspent: boolean; confirmations: number; coinbase?: boolean }> }>(
        { action: "checkUnspent", outpoints: chunk.map((u) => ({ txid: u.txid, vout: u.vout })) },
      );
      const m = new Map(j.results.map((r) => [`${r.txid}:${r.vout}`, r]));
      for (const u of chunk) {
        const r = m.get(`${u.txid}:${u.vout}`);
        if (!r) { out.push(u); continue; }
        if (!r.unspent) continue;
        out.push({ ...u, confirmations: r.confirmations > 0 ? r.confirmations : u.confirmations, coinbase: r.coinbase === true });
      }
    } catch {
      out.push(...chunk);
    }
  }
  return out;
}

const rawTxCache = new Map<string, string>();
/** Seed the cache with a tx we just signed, so chained spends can reference it. */
export function rememberRawTx(txid: string, hex: string) {
  rawTxCache.set(txid, hex);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Full raw hex of a transaction — Ledger needs every parent tx in full.
 *  Comes from our own full node, retried with backoff so a transient network
 *  hiccup doesn't kill a long batch run. */
export async function getRawTx(txid: string): Promise<string> {
  const hit = rawTxCache.get(txid);
  if (hit) return hit;
  let lastErr: unknown;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const j = await relay<{ hex: string }>({ action: "rawTx", txid });
      if (!j?.hex) throw new Error("Relay: no hex");
      const hex = String(j.hex);
      rawTxCache.set(txid, hex);
      return hex;
    } catch (e) {
      lastErr = e;
    }
    await sleep(2000 * 2 ** attempt);
  }
  throw new Error(
    `Raw tx lookup failed for ${txid.slice(0, 12)}… (${lastErr instanceof Error ? lastErr.message : String(lastErr)})`,
  );
}

/** Broadcast a signed transaction via our full node. Returns the txid. */
export async function pushTx(hex: string): Promise<string> {
  try {
    const j = await relay<{ txid: string }>({ action: "push", hex });
    if (j?.txid) return String(j.txid);
    throw new Error("Relay: no txid");
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/missing inputs|already spent|inputs-missingorspent/i.test(msg)) {
      throw new Error(
        "Some of these coins were already spent (likely by an earlier send that is still confirming). Wait a minute, refresh balances, then review again.",
      );
    }
    throw new Error(msg || "Broadcast failed");
  }
}

export function txExplorerUrl(txid: string): string {
  return `https://blockchair.com/dogecoin/transaction/${txid}`;
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

export type AddrTx = {
  hash: string;
  time: string | null;
  blockId: number | null;
  balanceChange: number; // koinu, signed
  address: string;
};

/** Recent transactions touching an address (newest first). */
export async function getAddressTxs(address: string, limit = 15): Promise<AddrTx[]> {
  const j = await relay<{ txs: Array<{ hash: string; time: string | null; blockId: number | null; balanceChange: number }> }>(
    { action: "addressTxs", address, limit },
  );
  return (j?.txs ?? []).map((t) => ({
    hash: t.hash,
    time: t.time,
    blockId: t.blockId,
    balanceChange: Number(t.balanceChange ?? 0),
    address,
  }));
}
