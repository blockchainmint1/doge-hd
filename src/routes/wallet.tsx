import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";
import { ExternalLink, ShieldCheck, Loader2, KeyRound } from "lucide-react";

import {
  getDogeAddresses,
  verifyDogeAddress,
  deriveDogeAddresses,
  type DogeAddress,
} from "@/lib/doge/ledger-btc";

import { getAddressStats, formatDoge, explorerUrl, getDogePriceUsd, type AddrStats } from "@/lib/doge/explorer";
import { SendPanel } from "@/components/doge/send-panel";
import { ConsolidatePanel } from "@/components/doge/consolidate-panel";
import { PrivateKeyPanel } from "@/components/doge/private-key-panel";
import type { ImportedPrivateKey } from "@/lib/doge/private-key";
import { SeedPanel } from "@/components/doge/seed-panel";
import { VaultPanel } from "@/components/vault/vault-panel";
import type { VaultPairing } from "@/lib/vault/doge-vault";
import { ReceivePanel } from "@/components/doge/receive-panel";
import { HistoryPanel } from "@/components/doge/history-panel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { HDKey } from "@scure/bip32";
import { wifForPath } from "@/lib/doge/seed";


export const Route = createFileRoute("/wallet")({
  validateSearch: (search) =>
    z
      .object({ mode: z.enum(["seed", "ledger", "private-key"]).optional() })
      .parse(search),
  head: () => ({
    meta: [
      { title: "Wallet — DOGE Ledger Reader" },
      {
        name: "description",
        content:
          "Connect a Ledger with the Dogecoin app open. Derive receive addresses across accounts and see live DOGE balances.",
      },
      { property: "og:title", content: "Wallet — DOGE Ledger Reader" },
      { property: "og:description", content: "Manage Dogecoin with Ledger, HME Vault, a recovery phrase, or a private key." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: WalletPage,
});

type Row = DogeAddress & { stats?: AddrStats; loading?: boolean; error?: string };

function WalletPage() {
  const { mode } = Route.useSearch();
  const seedRef = useRef<HTMLDivElement | null>(null);
  const privateKeyRef = useRef<HTMLDivElement | null>(null);
  const ledgerRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (mode === "private-key" && privateKeyRef.current) {
      privateKeyRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (mode === "seed" && seedRef.current) {
      seedRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (mode === "ledger" && ledgerRef.current) {
      ledgerRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [mode]);

  const [count, setCount] = useState(5);
  const [accountIndex, setAccountIndex] = useState(0);
  const [connecting, setConnecting] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [verifying, setVerifying] = useState<string | null>(null);
  const [deepScanning, setDeepScanning] = useState(false);
  const [deepProgress, setDeepProgress] = useState<string>("");
  const [privateKey, setPrivateKey] = useState<ImportedPrivateKey | null>(null);
  const [seedRoot, setSeedRoot] = useState<HDKey | null>(null);
  const [wifs, setWifs] = useState<Record<string, string>>({});
  const [price, setPrice] = useState<number | null>(null);
  const [vault, setVault] = useState<VaultPairing | null>(null);
  const [vaultActive, setVaultActive] = useState(false);

  useEffect(() => {
    void getDogePriceUsd().then(setPrice);
  }, []);




  function revealWif(path: string) {
    setWifs((prev) => {
      if (prev[path]) {
        const next = { ...prev };
        delete next[path];
        return next;
      }
      if (!seedRoot) return prev;
      try {
        return { ...prev, [path]: wifForPath(seedRoot, path).wif };
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
        return prev;
      }
    });
  }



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
    setSeedRoot(null);
    setPrivateKey(null);
    setWifs({});
    setVaultActive(false);
    try {
      toast.info("Requesting Ledger — open the Dogecoin app on your device");
      const addrs = await getDogeAddresses(count, accountIndex, 0);
      const initial: Row[] = addrs.map((a) => ({ ...a, loading: true }));
      setRows(initial);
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
      console.error("[doge-ledger]", e);
    } finally {
      setConnecting(false);
    }
  }

  async function deepScan() {
    setDeepScanning(true);
    setRows([]);
    setSeedRoot(null);
    setPrivateKey(null);
    setWifs({});
    setVaultActive(false);
    setDeepProgress("Opening Ledger…");
    const GAP_LIMIT = 20;
    const MAX_ACCOUNTS = 5;
    const found: Row[] = [];
    try {
      toast.info("Deep scan — open the Dogecoin app on your device");
      type Bucket = { account: number; chain: 0 | 1; lastUsed: number; nextIndex: number; done: boolean };
      const buckets: Bucket[] = [];
      for (let a = 0; a < MAX_ACCOUNTS; a++) {
        buckets.push({ account: a, chain: 0, lastUsed: -1, nextIndex: 0, done: false });
        buckets.push({ account: a, chain: 1, lastUsed: -1, nextIndex: 0, done: false });
      }

      const buildBatch = (): Array<{ accountIndex: number; chain: 0 | 1; index: number }> => {
        const jobs: Array<{ accountIndex: number; chain: 0 | 1; index: number }> = [];
        for (const b of buckets) {
          if (b.done) continue;
          jobs.push({ accountIndex: b.account, chain: b.chain, index: b.nextIndex });
        }
        return jobs;
      };

      // eslint-disable-next-line no-constant-condition
      while (true) {
        const jobs = buildBatch();
        if (jobs.length === 0) break;

        setDeepProgress(`Deriving ${jobs.length} address${jobs.length === 1 ? "" : "es"}…`);
        const roundResults: Array<{ job: typeof jobs[number]; addr: DogeAddress }> = [];
        await deriveDogeAddresses(jobs, (job, addr) => {
          roundResults.push({ job, addr });
        });

        setDeepProgress(`Checking balances for ${roundResults.length} address${roundResults.length === 1 ? "" : "es"}…`);
        await Promise.all(
          roundResults.map(async ({ job, addr }) => {
            const bucket = buckets.find(
              (b) => b.account === job.accountIndex && b.chain === job.chain,
            )!;
            try {
              const stats = await getAddressStats(addr.address);
              const used = stats.txCount > 0 || stats.confirmed > 0 || stats.unconfirmed > 0;
              if (used) {
                bucket.lastUsed = job.index;
                found.push({ ...addr, stats });
                setRows((prev) => {
                  const next = [...prev, { ...addr, stats } as Row];
                  next.sort((a, b) => a.path.localeCompare(b.path));
                  return next;
                });
              }
              bucket.nextIndex = job.index + 1;
              if (job.index - bucket.lastUsed >= GAP_LIMIT) {
                bucket.done = true;
              }
            } catch (e) {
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
      console.error("[doge-ledger] deep scan", e);
    } finally {
      setDeepScanning(false);
      setDeepProgress("");
    }
  }

  async function verify(row: Row) {
    // Ask the device for the row's own path. After a deep scan the rows span
    // several accounts and both chains, so list position is not the index.
    const m = /^m\/44'\/3'\/(\d+)'\/([01])\/(\d+)$/.exec(row.path);
    if (!m) {
      toast.error(`Can't verify ${row.path} on the device`);
      return;
    }
    setVerifying(row.address);
    try {
      toast.info("Confirm the address on your Ledger…");
      const shown = await verifyDogeAddress(Number(m[3]), Number(m[1]), Number(m[2]) as 0 | 1);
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
          Ledger · Dogecoin
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Open the Dogecoin app on your device, then click Connect.
        </p>

        <Card ref={ledgerRef as any} className="mt-8 p-4 sm:p-6">
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            Legacy (BIP44 · addresses start with D…)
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
              Walks BIP44 across accounts 0–4, both receive & change chains, with
              a gap limit of 20. This is how Ledger Live discovers your full balance.
            </p>
            {deepProgress && (
              <p className="w-full font-mono text-xs text-muted-foreground">{deepProgress}</p>
            )}
          </div>
        </Card>

        <div ref={seedRef} className="mt-6">
          <SeedPanel
            onReset={() => { setRows([]); setWifs({}); setPrivateKey(null); setVaultActive(false); }}
            onRoot={(r) => setSeedRoot(r)}
            onFound={(addr, stats) =>
              setRows((prev) => {
                if (prev.some((p) => p.path === addr.path)) return prev;
                const next = [...prev, { ...addr, stats } as Row];
                next.sort((a, b) => a.path.localeCompare(b.path));
                return next;
              })
            }
          />
        </div>

        <div className="mt-6">
          <VaultPanel
            pairing={vault}
            onChange={(p) => { setVault(p); if (!p) setVaultActive(false); }}
            onReset={() => { setRows([]); setWifs({}); setSeedRoot(null); setPrivateKey(null); setVaultActive(true); }}
            onFound={(addr, stats) =>
              setRows((prev) => {
                if (prev.some((p) => p.path === addr.path)) return prev;
                const next = [...prev, { ...addr, stats } as Row];
                next.sort((a, b) => a.path.localeCompare(b.path));
                return next;
              })
            }
          />
        </div>

        <div ref={privateKeyRef} className="mt-6">
          <PrivateKeyPanel
            activeKey={privateKey}
            onImport={(key) => {
              setPrivateKey(key); setSeedRoot(null); setVaultActive(false); setWifs({});
              setRows([{ path: "Imported private key", address: key.address, publicKey: Array.from(key.publicKey, (b) => b.toString(16).padStart(2, "0")).join(""), loading: true }]);
            }}
            onStats={(address, stats) => setRows((prev) => prev.map((row) => row.path === "Imported private key" && row.address === address ? { ...row, stats, loading: false } : row))}
            onError={(address) => setRows((prev) => prev.map((row) => row.path === "Imported private key" && row.address === address ? { ...row, loading: false, error: "Balance lookup failed" } : row))}
            onClear={() => { if (privateKey) { setPrivateKey(null); setRows([]); } }}
          />
        </div>

        <Tabs defaultValue="balances" className="mt-8">
          <TabsList className="font-mono">
            <TabsTrigger value="balances">Balances</TabsTrigger>
            <TabsTrigger value="receive">Receive</TabsTrigger>
            <TabsTrigger value="send">Send</TabsTrigger>
            <TabsTrigger value="history">History</TabsTrigger>
          </TabsList>

          <TabsContent value="balances" className="mt-4">
            {rows.length === 0 ? (
              <Card className="p-4 sm:p-6">
                <p className="text-sm text-muted-foreground">
                  No addresses loaded yet. Connect a Ledger, load HME Vault, or import a recovery phrase or private key above.
                </p>
              </Card>
            ) : (
          <Card className="p-4 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                Balances
              </div>
              <div className="font-mono text-sm">
                <span className="text-foreground">{formatDoge(totalConfirmed)}</span>
                <span className="text-muted-foreground"> DOGE</span>
                {price !== null && (
                  <span className="ml-2 text-xs text-muted-foreground">
                    ≈ ${((totalConfirmed / 1e8) * price).toLocaleString(undefined, {
                      maximumFractionDigits: 2,
                    })}
                  </span>
                )}
                {totalUnconfirmed !== 0 && (
                  <span className="ml-2 text-xs text-muted-foreground">
                    ({formatDoge(totalUnconfirmed)} pending)
                  </span>
                )}
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {rows.map((r) => (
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
                            {formatDoge(r.stats.confirmed)}
                          </span>
                          <span className="text-muted-foreground"> DOGE</span>
                          {r.stats.unconfirmed !== 0 && (
                            <span className="ml-2 text-xs text-muted-foreground">
                              ({formatDoge(r.stats.unconfirmed)} pending)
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
                      onClick={() => {
                        navigator.clipboard.writeText(r.address);
                        toast.success("Address copied");
                      }}
                      className="font-mono text-xs"
                    >
                      Copy
                    </Button>
                    {!seedRoot && !vaultActive && !privateKey && <Button
                      size="sm"
                      variant="outline"
                      onClick={() => verify(r)}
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
                    </Button>}
                    {seedRoot && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => revealWif(r.path)}
                        className="font-mono text-xs"
                      >
                        <KeyRound className="mr-1 h-3 w-3" />
                        {wifs[r.path] ? "Hide WIF" : "Reveal WIF"}
                      </Button>
                    )}
                    <a
                      href={explorerUrl(r.address)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center rounded-md border border-input bg-background px-2.5 py-1 font-mono text-xs text-foreground transition-colors hover:bg-accent"
                    >
                      <ExternalLink className="mr-1 h-3 w-3" /> Explorer
                    </a>
                  </div>
                  {wifs[r.path] && (
                    <div className="mt-3 rounded border border-destructive/40 bg-destructive/5 p-3">
                      <div className="font-mono text-[10px] uppercase tracking-widest text-destructive">
                        Private key (WIF) — never share
                      </div>
                      <div className="mt-1 break-all font-mono text-sm">{wifs[r.path]}</div>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="mt-2 font-mono text-xs"
                        onClick={() => {
                          navigator.clipboard.writeText(wifs[r.path]!);
                          toast.success("WIF copied");
                        }}
                      >
                        Copy WIF
                      </Button>
                    </div>
                  )}
                </div>
              ))}

            </div>
          </Card>
            )}
          </TabsContent>

          <TabsContent value="receive" className="mt-4">
            <ReceivePanel
              addresses={rows.map((r) => ({
                address: r.address,
                path: r.path,
                used: (r.stats?.txCount ?? 0) > 0,
              }))}
            />
          </TabsContent>

          <TabsContent value="send" className="mt-4">
            <SendPanel
              key={privateKey ? `send-private:${privateKey.address}` : vaultActive ? "send-vault" : seedRoot ? "send-seed" : "send-ledger"}
              privateKey={privateKey}
              seedRoot={vaultActive ? null : seedRoot}
              vault={vaultActive ? vault : null}
              sources={rows
                .filter((r) => (r.stats?.confirmed ?? 0) > 0)
                .map((r) => ({
                  address: r.address,
                  path: r.path,
                  confirmed: r.stats!.confirmed,
                }))}
            />
            {vaultActive ? (
              <Card className="mt-6 p-4 sm:p-6">
                <p className="text-xs text-muted-foreground">
                  Consolidating with HME Vault: use Send above with “Send everything” to your own address — each
                  batch is one Vault QR signature.
                </p>
              </Card>
            ) : (
            <ConsolidatePanel
              key={privateKey ? `consolidate-private:${privateKey.address}` : seedRoot ? "consolidate-seed" : "consolidate-ledger"}
              privateKey={privateKey}
              seedRoot={seedRoot}
              sources={rows
                .filter((r) => (r.stats?.confirmed ?? 0) > 0)
                .map((r) => ({
                  address: r.address,
                  path: r.path,
                  confirmed: r.stats!.confirmed,
                }))}
            />
            )}
          </TabsContent>

          <TabsContent value="history" className="mt-4">
            <HistoryPanel
              addresses={rows.map((r) => ({ address: r.address, path: r.path }))}
            />
          </TabsContent>
        </Tabs>


        <div className="mt-8 rounded border border-border/70 bg-muted/20 p-4 text-xs text-muted-foreground">
          <p>
            Requires desktop Chrome, Edge, Brave, or Opera over HTTPS. Install
            the Dogecoin app on your Ledger via Ledger Live and open it before
            clicking Connect. Balances, coins and broadcasts go through our
            NowNodes relay. HME Vault pairing is watch-only; the Vault signs offline by QR.
          </p>
        </div>

      </main>
    </div>
  );
}
