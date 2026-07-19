// Dogecoin explorer client. Uses the public Trezor blockbook API
// (https://doge1.trezor.io) which is CORS-enabled and returns balances in
// koinu (1 DOGE = 1e8 koinu).
const BASE = "https://doge1.trezor.io/api/v2";

export type AddrStats = {
  address: string;
  confirmed: number; // koinu (1 DOGE = 1e8)
  unconfirmed: number;
  txCount: number;
};

type AddrResponse = {
  address: string;
  balance: string;
  unconfirmedBalance?: string;
  txs?: number;
  unconfirmedTxs?: number;
};

export async function getAddressStats(address: string): Promise<AddrStats> {
  const r = await fetch(`${BASE}/address/${encodeURIComponent(address)}?details=basic`);
  if (!r.ok) throw new Error(`Explorer error ${r.status}`);
  const j = (await r.json()) as AddrResponse;
  return {
    address,
    confirmed: Number(j.balance ?? "0"),
    unconfirmed: Number(j.unconfirmedBalance ?? "0"),
    txCount: (j.txs ?? 0) + (j.unconfirmedTxs ?? 0),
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
