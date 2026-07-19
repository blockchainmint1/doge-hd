// Litecoin explorer client. Uses the public litecoinspace.org API (a
// mempool.space fork), which supports CORS from the browser.
const BASE = "https://litecoinspace.org/api";

export type AddrStats = {
  address: string;
  confirmed: number; // litoshis (1 LTC = 1e8)
  unconfirmed: number;
  txCount: number;
};

type ChainStats = {
  funded_txo_sum: number;
  spent_txo_sum: number;
  tx_count: number;
};

type AddrResponse = {
  chain_stats: ChainStats;
  mempool_stats: ChainStats;
};

export async function getAddressStats(address: string): Promise<AddrStats> {
  const r = await fetch(`${BASE}/address/${encodeURIComponent(address)}`);
  if (!r.ok) throw new Error(`Explorer error ${r.status}`);
  const j = (await r.json()) as AddrResponse;
  const confirmed = j.chain_stats.funded_txo_sum - j.chain_stats.spent_txo_sum;
  const unconfirmed = j.mempool_stats.funded_txo_sum - j.mempool_stats.spent_txo_sum;
  return {
    address,
    confirmed,
    unconfirmed,
    txCount: j.chain_stats.tx_count + j.mempool_stats.tx_count,
  };
}

export function formatLtc(litoshis: number): string {
  const sign = litoshis < 0 ? "-" : "";
  const n = Math.abs(litoshis);
  const whole = Math.floor(n / 1e8);
  const frac = (n % 1e8).toString().padStart(8, "0").replace(/0+$/, "");
  return frac ? `${sign}${whole}.${frac}` : `${sign}${whole}`;
}

export function explorerUrl(address: string): string {
  return `https://litecoinspace.org/address/${address}`;
}
