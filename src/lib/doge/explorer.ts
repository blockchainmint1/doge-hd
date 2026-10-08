// Dogecoin explorer client. Uses the public Blockchair API which is
// CORS-enabled and returns balances in koinu (1 DOGE = 1e8 koinu).
const BASE = "https://api.blockchair.com/dogecoin";

export type AddrStats = {
  address: string;
  confirmed: number; // koinu (1 DOGE = 1e8)
  unconfirmed: number;
  txCount: number;
};

type BlockchairAddr = {
  balance?: number;
  unconfirmed_balance?: number;
  transaction_count?: number | null;
  output_count?: number;
};

export async function getAddressStats(address: string): Promise<AddrStats> {
  const r = await fetch(
    `${BASE}/dashboards/address/${encodeURIComponent(address)}?limit=0`,
  );
  if (!r.ok) throw new Error(`Explorer error ${r.status}`);
  const j = await r.json();
  const info: BlockchairAddr = j?.data?.[address]?.address ?? {};
  const txCount =
    info.transaction_count ?? info.output_count ?? 0;
  return {
    address,
    confirmed: Number(info.balance ?? 0),
    unconfirmed: Number(info.unconfirmed_balance ?? 0),
    txCount: Number(txCount) || 0,
  };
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
};

/** Dogecoin requires mined coins to wait 240 blocks (~4h) before spending. */
export const MATURITY_CONFS = 240;

/** BlockCypher UTXOs — accounts for spends still waiting in the mempool. */
async function utxosFromBlockcypher(address: string): Promise<RawUtxo[]> {
  const r = await fetch(
    `https://api.blockcypher.com/v1/doge/main/addrs/${address}?unspentOnly=true&includeScript=false&limit=2000`,
  );
  if (!r.ok) throw new Error(`BlockCypher UTXO lookup failed (${r.status})`);
  const j = await r.json();
  const refs: Array<{ tx_hash: string; tx_output_n: number; value: number; confirmations?: number; spent?: boolean; double_spend?: boolean }> =
    [...(j?.txrefs ?? []), ...(j?.unconfirmed_txrefs ?? [])];
  const seen = new Set<string>();
  const out: RawUtxo[] = [];
  for (const t of refs) {
    if (t.tx_output_n < 0 || t.spent || t.double_spend) continue;
    const key = `${t.tx_hash}:${t.tx_output_n}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ txid: t.tx_hash, vout: Number(t.tx_output_n), value: Number(t.value), address, confirmations: Number(t.confirmations ?? 0) });
  }
  return out;
}

async function utxosFromBlockchair(address: string): Promise<RawUtxo[]> {
  const q = `recipient(${address}),is_spent(false)`;
  const r = await fetch(
    `${BASE}/outputs?q=${encodeURIComponent(q)}&limit=100&s=value(desc)`,
  );
  if (!r.ok) throw new Error(`UTXO lookup failed (${r.status})`);
  const j = await r.json();
  const rows: Array<{
    transaction_hash: string;
    index: number;
    value: number;
    block_id?: number;
  }> = j?.data ?? [];
  // Blockchair doesn't report confirmations, but it does say which block each
  // payout landed in — compare against the chain tip from our own full node
  // so the 240-confirmation maturity hold still works on this fallback path.
  const tip = await chainHeight();
  return rows.map((o) => ({
    txid: o.transaction_hash,
    vout: Number(o.index),
    value: Number(o.value),
    address,
    confirmations:
      tip > 0 && typeof o.block_id === "number" && o.block_id > 0
        ? tip - o.block_id + 1
        : undefined,
  }));
}

let tipCache = { height: 0, at: 0 };
/** Current chain tip, read from the NowNodes full node through the relay. */
async function chainHeight(): Promise<number> {
  if (tipCache.height > 0 && Date.now() - tipCache.at < 60_000) {
    return tipCache.height;
  }
  try {
    const j = await relay<{ height: number }>({ action: "height" });
    const h = Number(j?.height ?? 0);
    if (h > 0) tipCache = { height: h, at: Date.now() };
    return h;
  } catch {
    return tipCache.height;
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

/** Server-side relay (src/routes/api/public/doge/proxy.ts). BlockCypher and
 *  SoChain don't send CORS headers, so the browser can't call them directly —
 *  the relay fetches them server-side where CORS doesn't apply. */
async function relay<T>(body: Record<string, string>): Promise<T> {
  const r = await fetch("/api/public/doge/proxy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(String(j?.error ?? `Relay failed (${r.status})`));
  return j as T;
}

type BlockcypherAddrJson = {
  txrefs?: Array<{ tx_hash: string; tx_output_n: number; value: number; confirmations?: number; spent?: boolean; double_spend?: boolean }>;
  unconfirmed_txrefs?: Array<{ tx_hash: string; tx_output_n: number; value: number; confirmations?: number; spent?: boolean; double_spend?: boolean }>;
};

function parseBlockcypherUtxos(j: BlockcypherAddrJson, address: string): RawUtxo[] {
  const refs = [...(j?.txrefs ?? []), ...(j?.unconfirmed_txrefs ?? [])];
  const seen = new Set<string>();
  const out: RawUtxo[] = [];
  for (const t of refs) {
    if (t.tx_output_n < 0 || t.spent || t.double_spend) continue;
    const key = `${t.tx_hash}:${t.tx_output_n}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ txid: t.tx_hash, vout: Number(t.tx_output_n), value: Number(t.value), address, confirmations: Number(t.confirmations ?? 0) });
  }
  return out;
}

/** Unspent outputs for a single address. BlockCypher first (mempool-aware)
 *  — directly, or via the server relay when the browser is blocked —
 *  with Blockchair as a fallback. */
export async function getUtxos(address: string): Promise<RawUtxo[]> {
  let list: RawUtxo[];
  try {
    list = await utxosFromBlockcypher(address);
  } catch {
    try {
      const j = await relay<BlockcypherAddrJson>({ action: "utxos", address });
      list = parseBlockcypherUtxos(j, address);
    } catch {
      list = await utxosFromBlockchair(address);
    }
  }
  return await dropSpent(list);
}

/** Ask our full node which coins are truly still unspent (mempool included).
 *  Explorer indexes lag and list already-spent coins, which made broadcasts
 *  fail with "already spent". */
async function dropSpent(list: RawUtxo[]): Promise<RawUtxo[]> {
  if (list.length === 0) return list;
  const out: RawUtxo[] = [];
  for (let i = 0; i < list.length; i += 500) {
    const chunk = list.slice(i, i + 500);
    try {
      const j = await relay<{ results: Array<{ txid: string; vout: number; unspent: boolean; confirmations: number }> }>(
        { action: "checkUnspent", outpoints: chunk.map((u) => ({ txid: u.txid, vout: u.vout })) } as never,
      );
      const m = new Map(j.results.map((r) => [`${r.txid}:${r.vout}`, r]));
      for (const u of chunk) {
        const r = m.get(`${u.txid}:${u.vout}`);
        if (!r) { out.push(u); continue; }
        if (!r.unspent) continue;
        out.push({ ...u, confirmations: r.confirmations > 0 ? r.confirmations : u.confirmations });
      }
    } catch {
      out.push(...chunk);
    }
  }
  return out;
}

/** Broadcast via BlockCypher (fallback). */
async function pushViaBlockcypher(hex: string): Promise<string> {
  const r = await fetch("https://api.blockcypher.com/v1/doge/main/txs/push", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tx: hex }),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(String(j?.error ?? `BlockCypher broadcast failed (${r.status})`));
  const txid = j?.tx?.hash;
  if (!txid) throw new Error("BlockCypher returned no transaction id");
  return String(txid);
}

const rawTxCache = new Map<string, string>();
/** Seed the cache with a tx we just signed, so chained spends can reference it. */
export function rememberRawTx(txid: string, hex: string) {
  rawTxCache.set(txid, hex);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function rawFromBlockchair(txid: string): Promise<string> {
  const r = await fetch(`${BASE}/raw/transaction/${txid}`);
  if (!r.ok) throw new Error(`Blockchair ${r.status}`);
  const j = await r.json();
  const hex: string | undefined =
    j?.data?.[txid]?.raw_transaction ?? j?.data?.[txid]?.decoded_raw_transaction?.hex;
  if (!hex) throw new Error("Blockchair: no hex");
  return hex;
}

async function rawFromBlockcypher(txid: string): Promise<string> {
  const r = await fetch(
    `https://api.blockcypher.com/v1/doge/main/txs/${txid}?includeHex=true&limit=1`,
  );
  if (!r.ok) throw new Error(`BlockCypher ${r.status}`);
  const j = await r.json();
  if (!j?.hex) throw new Error("BlockCypher: no hex");
  return String(j.hex);
}

async function rawFromSochain(txid: string): Promise<string> {
  const r = await fetch(`https://sochain.com/api/v2/get_tx/DOGE/${txid}`);
  if (!r.ok) throw new Error(`SoChain ${r.status}`);
  const j = await r.json();
  const hex: string | undefined = j?.data?.tx_hex;
  if (!hex) throw new Error("SoChain: no hex");
  return hex;
}

/** Full raw hex of a transaction — Ledger needs every parent tx in full.
 *  Tries Blockchair, BlockCypher, and SoChain in turn, retrying with
 *  backoff so a transient network hiccup doesn't kill a long batch run. */
export async function getRawTx(txid: string): Promise<string> {
  const hit = rawTxCache.get(txid);
  if (hit) return hit;
  const viaRelay = async () => {
    const j = await relay<{ hex: string }>({ action: "rawTx", txid });
    if (!j?.hex) throw new Error("Relay: no hex");
    return String(j.hex);
  };
  let lastErr: unknown;
  for (let attempt = 0; attempt < 6; attempt++) {
    for (const src of [viaRelay, rawFromBlockchair, rawFromBlockcypher, rawFromSochain]) {
      try {
        const hex = await src(txid);
        rawTxCache.set(txid, hex);
        return hex;
      } catch (e) {
        lastErr = e;
      }
    }
    await sleep(2000 * 2 ** attempt);
  }
  throw new Error(
    `Raw tx lookup failed for ${txid.slice(0, 12)}… (${lastErr instanceof Error ? lastErr.message : String(lastErr)})`,
  );
}

/** Broadcast a signed transaction. Returns the txid. */
export async function pushTx(hex: string): Promise<string> {
  const msgs: string[] = [];

  // 1. Relay — NowNodes full node first, then Blockchair, then BlockCypher.
  try {
    const j = await relay<{ txid: string }>({ action: "push", hex });
    if (j?.txid) return String(j.txid);
    msgs.push("Relay: no txid");
  } catch (e) {
    msgs.push(e instanceof Error ? e.message : String(e));
  }

  // 2. Blockchair direct.
  try {
    const r = await fetch(`${BASE}/push/transaction`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ data: hex }).toString(),
    });
    const j = await r.json().catch(() => null);
    if (r.ok && j?.data?.transaction_hash) return String(j.data.transaction_hash);
    msgs.push(
      String(j?.context?.error ?? j?.data?.error ?? `Broadcast failed (${r.status})`),
    );
  } catch (e) {
    msgs.push(e instanceof Error ? e.message : String(e));
  }

  // 3. BlockCypher direct.
  try {
    return await pushViaBlockcypher(hex);
  } catch (e) {
    msgs.push(e instanceof Error ? e.message : String(e));
  }

  const msg = msgs.join(" · ");
  if (/missing inputs|already spent|inputs-missingorspent/i.test(msg)) {
    throw new Error(
      "Some of these coins were already spent (likely by an earlier send that is still confirming). Wait a minute, refresh balances, then review again.",
    );
  }
  throw new Error(msg || "Broadcast failed");
}

export function txExplorerUrl(txid: string): string {
  return `https://blockchair.com/dogecoin/transaction/${txid}`;
}

// ---------------------------------------------------------------------------
// History + price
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
  const r = await fetch(
    `${BASE}/dashboards/address/${encodeURIComponent(address)}?limit=${limit}&transaction_details=true`,
  );
  if (!r.ok) throw new Error(`Explorer error ${r.status}`);
  const j = await r.json();
  const txs: Array<{
    hash?: string;
    time?: string | null;
    block_id?: number | null;
    balance_change?: number;
  }> = j?.data?.[address]?.transactions ?? [];
  return txs
    .filter((t) => typeof t === "object" && t?.hash)
    .map((t) => ({
      hash: String(t.hash),
      time: t.time ?? null,
      blockId: typeof t.block_id === "number" ? t.block_id : null,
      balanceChange: Number(t.balance_change ?? 0),
      address,
    }));
}

/** Current DOGE price in USD (Blockchair publishes it on every response). */
export async function getDogePriceUsd(): Promise<number | null> {
  try {
    const r = await fetch(`${BASE}/stats`);
    if (!r.ok) return null;
    const j = await r.json();
    const p = j?.data?.market_price_usd ?? j?.context?.market_price_usd;
    return typeof p === "number" ? p : null;
  } catch {
    return null;
  }
}
