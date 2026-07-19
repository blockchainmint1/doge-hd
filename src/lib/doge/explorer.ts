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
