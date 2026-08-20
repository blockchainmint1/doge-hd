import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Loader2, ExternalLink, ArrowDownLeft, ArrowUpRight } from "lucide-react";
import {
  getAddressTxs,
  formatDoge,
  txExplorerUrl,
  type AddrTx,
} from "@/lib/doge/explorer";

export function HistoryPanel({
  addresses,
}: {
  addresses: Array<{ address: string; path: string }>;
}) {
  const [txs, setTxs] = useState<AddrTx[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (addresses.length === 0) return;
    setLoading(true);
    setError(null);
    try {
      const all: AddrTx[] = [];
      for (const a of addresses.slice(0, 25)) {
        try {
          const rows = await getAddressTxs(a.address, 10);
          all.push(...rows);
        } catch {
          /* skip address on explorer hiccup */
        }
      }
      const seen = new Set<string>();
      const merged = all
        .filter((t) => {
          const k = `${t.hash}:${t.address}`;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        })
        .sort((a, b) => (b.time ?? "").localeCompare(a.time ?? ""));
      setTxs(merged);
      if (merged.length === 0) setError("No transactions found for these addresses.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [addresses]);

  useEffect(() => {
    void load();
  }, [load]);

  if (addresses.length === 0) {
    return (
      <Card className="p-4 sm:p-6">
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
          History
        </p>
        <p className="mt-3 text-sm text-muted-foreground">
          Connect a Ledger or import a seed phrase to load transaction history.
        </p>
      </Card>
    );
  }

  return (
    <Card className="p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
          Transaction history
        </p>
        <Button
          size="sm"
          variant="outline"
          className="font-mono text-xs"
          onClick={() => void load()}
          disabled={loading}
        >
          {loading ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : null}
          Refresh
        </Button>
      </div>

      {error && <p className="mt-3 text-sm text-muted-foreground">{error}</p>}

      <div className="mt-4 space-y-2">
        {txs.map((t) => {
          const incoming = t.balanceChange >= 0;
          return (
            <div
              key={`${t.hash}:${t.address}`}
              className="rounded border border-border p-3"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex items-center gap-2 font-mono text-sm">
                  {incoming ? (
                    <ArrowDownLeft className="h-4 w-4 text-emerald-500" />
                  ) : (
                    <ArrowUpRight className="h-4 w-4 text-destructive" />
                  )}
                  <span className={incoming ? "text-emerald-500" : "text-destructive"}>
                    {incoming ? "+" : ""}
                    {formatDoge(t.balanceChange)} DOGE
                  </span>
                </div>
                <div className="font-mono text-xs text-muted-foreground">
                  {t.time ?? (t.blockId ? `block ${t.blockId}` : "pending")}
                </div>
              </div>
              <div className="mt-1 break-all font-mono text-xs text-muted-foreground">
                {t.address}
              </div>
              <a
                href={txExplorerUrl(t.hash)}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-center break-all font-mono text-xs text-foreground underline-offset-4 hover:underline"
              >
                <ExternalLink className="mr-1 h-3 w-3 shrink-0" /> {t.hash}
              </a>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
