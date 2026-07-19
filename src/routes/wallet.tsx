import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";
import { ExternalLink, ShieldCheck, Loader2 } from "lucide-react";

import {
  getLtcAddresses,
  verifyLtcAddress,
  deriveLtcAddresses,
  type LtcAccountType,
  type LtcAddress,
} from "@/lib/ltc/ledger-btc";

import { getAddressStats, formatLtc, explorerUrl, type AddrStats } from "@/lib/ltc/explorer";

export const Route = createFileRoute("/wallet")({
  head: () => ({
    meta: [
      { title: "Wallet — LTC Ledger Reader" },
      {
        name: "description",
        content:
          "Connect a Ledger with the Litecoin app open. Derive receive addresses across native SegWit, wrapped SegWit, and legacy accounts, and see live balances.",
      },
      { property: "og:title", content: "Wallet — LTC Ledger Reader" },
      { property: "og:description", content: "Read Litecoin balances from a Ledger device." },
    ],
  }),
  component: WalletPage,
});

type Row = LtcAddress & { stats?: AddrStats; loading?: boolean; error?: string };

const ACCOUNT_LABELS: Record<LtcAccountType, string> = {
  bech32: "Native SegWit (BIP84 · ltc1…)",
  p2sh: "Wrapped SegWit (BIP49 · M…)",
  legacy: "Legacy (BIP44 · L…)",
};

function WalletPage() {
  const [accountType, setAccountType] = useState<LtcAccountType>("bech32");
  const [count, setCount] = useState(5);
  const [accountIndex, setAccountIndex] = useState(0);
  const [connecting, setConnecting] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [verifying, setVerifying] = useState<string | null>(null);
  const [deepScanning, setDeepScanning] = useState(false);
  const [deepProgress, setDeepProgress] = useState<string>("");


  const totalConfirmed = useMemo(
    () => rows.reduce((s, r) => s + (r.stats?.confirmed ?? 0), 0),
    [rows],
  );
  const totalUnconfirmed = useMemo(
    () => rows.reduce((s, r) => s + (r.stats?.unconfirmed ?? 0), 0),
    [rows],
  );

  async function connect() {
    setConnecting(true);
    setRows([]);
    try {
      toast.info("Requesting Ledger — open the Litecoin app on your device");
      const addrs = await getLtcAddresses(accountType, count, accountIndex, 0);
      const initial: Row[] = addrs.map((a) => ({ ...a, loading: true }));
      setRows(initial);
      // fetch balances in parallel
      await Promise.all(
        addrs.map(async (a, i) => {
          try {
            const stats = await getAddressStats(a.address);
            setRows((prev) => {
              const next = [...prev];
              next[i] = { ...next[i], stats, loading: false };
              return next;
            });
          } catch (e) {
            setRows((prev) => {
              const next = [...prev];
              next[i] = {
                ...next[i],
                loading: false,
                error: e instanceof Error ? e.message : "explorer error",
              };
              return next;
            });
          }
        }),
      );
      toast.success(`Loaded ${addrs.length} address${addrs.length === 1 ? "" : "es"}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(`Ledger read failed: ${msg}`);
      // eslint-disable-next-line no-console
      console.error("[ltc-ledger]", e);
    } finally {
      setConnecting(false);
    }
  }

  async function deepScan() {
    setDeepScanning(true);
    setRows([]);
    setDeepProgress("Opening Ledger…");
    const GAP_LIMIT = 20;
    const MAX_ACCOUNTS = 5; // account indices 0..4
    const types: LtcAccountType[] = ["bech32", "p2sh", "legacy"];
    const found: Row[] = [];
    try {
      toast.info("Deep scan — open the Litecoin app on your device");
      // Build discovery plan: for each type × accountIndex × chain, walk
      // indices until GAP_LIMIT consecutive unused addresses are seen.
      // We can't precompute all jobs (each depends on previous results),
      // so we drive the derive callback with runtime bookkeeping.
      type Bucket = { type: LtcAccountType; account: number; chain: 0 | 1; lastUsed: number; nextIndex: number; done: boolean };
      const buckets: Bucket[] = [];
      for (const t of types) {
        for (let a = 0; a < MAX_ACCOUNTS; a++) {
          buckets.push({ type: t, account: a, chain: 0, lastUsed: -1, nextIndex: 0, done: false });
          buckets.push({ type: t, account: a, chain: 1, lastUsed: -1, nextIndex: 0, done: false });
        }
      }
      // Also short-circuit an account if its receive chain (chain 0, index 0)
      // has never been used — skip remaining higher account indices for that type.
      const accountUsed: Record<string, boolean> = {};

      const nextJob = () => {
        for (const b of buckets) {
          if (b.done) continue;
          // Skip untouched higher accounts (BIP44: don't scan account n+1 if n unused)
          if (b.account > 0) {
            const prev = accountUsed[`${b.type}:${b.account - 1}`];
            if (prev === false) { b.done = true; continue; }
            if (prev === undefined) continue; // wait for previous account result
          }
          return b;
        }
        return null;
      };

      // We need to run derivations sequentially since Ledger transport is
      // single-threaded, but keep transport open across all of them.
      const pending: Array<{ b: Bucket; addr: LtcAddress }> = [];
      // Collect the next batch of jobs the plan currently allows.
      const buildBatch = (): Array<{ accountType: LtcAccountType; accountIndex: number; chain: 0 | 1; index: number }> => {
        const out: typeof pending = [];
        const jobs: Array<{ accountType: LtcAccountType; accountIndex: number; chain: 0 | 1; index: number }> = [];
        for (const b of buckets) {
          if (b.done) continue;
          if (b.account > 0) {
            const prev = accountUsed[`${b.type}:${b.account - 1}`];
            if (prev === false) { b.done = true; continue; }
            if (prev === undefined) continue;
          }
          jobs.push({ accountType: b.type, accountIndex: b.account, chain: b.chain, index: b.nextIndex });
        }
        void out;
        return jobs;
      };

      // Iterative rounds — each round derives one address per active bucket,
      // then updates bucket state from explorer stats and rebuilds the next round.
      // eslint-disable-next-line no-constant-condition
      while (true) {
        const jobs = buildBatch();
        if (jobs.length === 0) {
          // Are any buckets waiting on unknown accountUsed? If all done or waiting
          // without progress, we're finished.
          const stillWorking = buckets.some((b) => !b.done && (b.account === 0 || accountUsed[`${b.type}:${b.account - 1}`] !== false));
          if (!stillWorking) break;
          // Nothing to do this round — should not happen; guard against infinite loop.
          break;
        }
        setDeepProgress(`Deriving ${jobs.length} address${jobs.length === 1 ? "" : "es"}…`);
        const roundResults: Array<{ job: typeof jobs[number]; addr: LtcAddress }> = [];
        await deriveLtcAddresses(jobs, (job, addr) => {
          roundResults.push({ job, addr });
        });

        // Look up stats for this round in parallel.
        setDeepProgress(`Checking balances for ${roundResults.length} address${roundResults.length === 1 ? "" : "es"}…`);
        await Promise.all(
          roundResults.map(async ({ job, addr }) => {
            const bucket = buckets.find(
              (b) => b.type === job.accountType && b.account === job.accountIndex && b.chain === job.chain,
            )!;
            try {
              const stats = await getAddressStats(addr.address);
              const used = stats.txCount > 0 || stats.confirmed > 0 || stats.unconfirmed > 0;
              if (used) {
                bucket.lastUsed = job.index;
                found.push({ ...addr, stats });
                setRows((prev) => {
                  const next = [...prev, { ...addr, stats } as Row];
                  // sort by path for stable display
                  next.sort((a, b) => a.path.localeCompare(b.path));
                  return next;
                });
              }
              bucket.nextIndex = job.index + 1;
              if (job.index - bucket.lastUsed >= GAP_LIMIT) {
                bucket.done = true;
              }
              // Track whether the account has any activity (from chain 0 index 0
              // being used, or from any address so far).
              if (used) accountUsed[`${bucket.type}:${bucket.account}`] = true;
              // If both chains of this account have finished with no usage,
              // mark the account itself unused so higher indices get skipped.
              if (bucket.done) {
                const sibling = buckets.find(
                  (b) => b.type === bucket.type && b.account === bucket.account && b.chain !== bucket.chain,
                );
                if (sibling?.done) {
                  const key = `${bucket.type}:${bucket.account}`;
                  if (accountUsed[key] === undefined) accountUsed[key] = false;
                }
              }
            } catch (e) {
              // On explorer error, retry next round by not advancing.
              // But avoid tight loops — mark it done to prevent lockup.
              bucket.done = true;
              // eslint-disable-next-line no-console
              console.warn("[deep-scan]", addr.address, e);
            }
          }),
        );
      }

      setDeepProgress("");
      toast.success(`Deep scan complete · ${found.length} used address${found.length === 1 ? "" : "es"}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      toast.error(`Deep scan failed: ${msg}`);
      // eslint-disable-next-line no-console
      console.error("[ltc-ledger] deep scan", e);
    } finally {
      setDeepScanning(false);
      setDeepProgress("");
    }
  }



  async function verify(row: Row, index: number) {
    setVerifying(row.address);
    try {
      toast.info("Confirm the address on your Ledger…");
      const shown = await verifyLtcAddress(accountType, index, accountIndex, 0);
      if (shown === row.address) {
        toast.success("Address matches");
      } else {
        toast.error("Address mismatch — do not use this address");
      }
    } catch (e) {
      toast.error(`Verify failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setVerifying(null);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Toaster />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <h1 className="font-mono text-2xl font-bold tracking-tight sm:text-4xl">
          Ledger · Litecoin
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Open the Litecoin app on your device, then click Connect.
        </p>

        <Card className="mt-8 p-4 sm:p-6">
          <Tabs
            value={accountType}
            onValueChange={(v) => setAccountType(v as LtcAccountType)}
          >
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="bech32">Native SegWit</TabsTrigger>
              <TabsTrigger value="p2sh">Wrapped SegWit</TabsTrigger>
              <TabsTrigger value="legacy">Legacy</TabsTrigger>
            </TabsList>
          </Tabs>
          <p className="mt-3 font-mono text-xs uppercase tracking-widest text-muted-foreground">
            {ACCOUNT_LABELS[accountType]}
          </p>

          <div className="mt-6 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <div>
              <Label htmlFor="acct" className="font-mono text-xs uppercase tracking-widest">
                Account index
              </Label>
              <Input
                id="acct"
                type="number"
                min={0}
                value={accountIndex}
                onChange={(e) => setAccountIndex(Math.max(0, Number(e.target.value) || 0))}
                className="mt-2 font-mono"
              />
            </div>
            <div>
              <Label htmlFor="cnt" className="font-mono text-xs uppercase tracking-widest">
                Addresses to read
              </Label>
              <Input
                id="cnt"
                type="number"
                min={1}
                max={50}
                value={count}
                onChange={(e) =>
                  setCount(Math.min(50, Math.max(1, Number(e.target.value) || 1)))
                }
                className="mt-2 font-mono"
              />
            </div>
            <Button
              onClick={connect}
              disabled={connecting}
              className="font-mono"
            >
              {connecting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Reading…
                </>
              ) : (
                <>Connect Ledger →</>
              )}
            </Button>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-border/60 pt-4">
            <Button
              onClick={deepScan}
              disabled={deepScanning || connecting}
              variant="secondary"
              className="font-mono"
            >
              {deepScanning ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Deep scanning…
                </>
              ) : (
                <>Deep Scan All Accounts</>
              )}
            </Button>
            <p className="text-xs text-muted-foreground">
              Walks BIP84 / BIP49 / BIP44 across accounts 0–4, both receive &
              change chains, with a gap limit of 20. This is how Ledger Live
              discovers your full balance.
            </p>
            {deepProgress && (
              <p className="w-full font-mono text-xs text-muted-foreground">{deepProgress}</p>
            )}
          </div>
        </Card>



        {rows.length > 0 && (
          <Card className="mt-6 p-4 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                Balances
              </div>
              <div className="font-mono text-sm">
                <span className="text-foreground">{formatLtc(totalConfirmed)}</span>
                <span className="text-muted-foreground"> LTC</span>
                {totalUnconfirmed !== 0 && (
                  <span className="ml-2 text-xs text-muted-foreground">
                    ({formatLtc(totalUnconfirmed)} pending)
                  </span>
                )}
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {rows.map((r, i) => (
                <div
                  key={r.path}
                  className="rounded border border-border p-3 sm:p-4"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="font-mono text-xs text-muted-foreground">{r.path}</div>
                    <div className="font-mono text-sm">
                      {r.loading ? (
                        <span className="text-muted-foreground">loading…</span>
                      ) : r.error ? (
                        <span className="text-destructive">{r.error}</span>
                      ) : r.stats ? (
                        <>
                          <span className="text-foreground">
                            {formatLtc(r.stats.confirmed)}
                          </span>
                          <span className="text-muted-foreground"> LTC</span>
                          {r.stats.unconfirmed !== 0 && (
                            <span className="ml-2 text-xs text-muted-foreground">
                              ({formatLtc(r.stats.unconfirmed)} pending)
                            </span>
                          )}
                          <span className="ml-2 text-xs text-muted-foreground">
                            · {r.stats.txCount} tx
                          </span>
                        </>
                      ) : null}
                    </div>
                  </div>
                  <div className="mt-2 break-all font-mono text-sm text-foreground">
                    {r.address}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => verify(r, i)}
                      disabled={verifying !== null}
                      className="font-mono text-xs"
                    >
                      {verifying === r.address ? (
                        <>
                          <Loader2 className="mr-1 h-3 w-3 animate-spin" /> Verifying…
                        </>
                      ) : (
                        <>
                          <ShieldCheck className="mr-1 h-3 w-3" /> Verify on device
                        </>
                      )}
                    </Button>
                    <a
                      href={explorerUrl(r.address)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center rounded-md border border-input bg-background px-2.5 py-1 font-mono text-xs text-foreground transition-colors hover:bg-accent"
                    >
                      <ExternalLink className="mr-1 h-3 w-3" /> Explorer
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}

        <div className="mt-8 rounded border border-border/70 bg-muted/20 p-4 text-xs text-muted-foreground">
          <p>
            Requires desktop Chrome, Edge, Brave, or Opera over HTTPS. Install
            the Litecoin app on your Ledger via Ledger Live and open it before
            clicking Connect. Balances come from the public litecoinspace.org
            API.
          </p>
        </div>
      </main>
    </div>
  );
}
