import { useState } from "react";
import type { HDKey } from "@scure/bip32";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";

import { getAddressStats, getAddressStatsReliable, type AddrStats } from "@/lib/doge/explorer";
import {
  deriveSeedAddresses,
  isValidMnemonic,
  seedRootFromMnemonic,
  type SeedAddress,
} from "@/lib/doge/seed";

export function SeedPanel({
  onReset,
  onFound,
  onRoot,
}: {
  onReset: () => void;
  onFound: (addr: SeedAddress, stats: AddrStats) => void;
  onRoot: (root: HDKey | null) => void;
}) {
  const [phrase, setPhrase] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [show, setShow] = useState(false);
  const [accountIndex, setAccountIndex] = useState(0);
  const [chain, setChain] = useState<0 | 1>(0);
  const [count, setCount] = useState(5);
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState("");
  const [loaded, setLoaded] = useState<string | null>(null);

  function root(): HDKey {
    if (!isValidMnemonic(phrase)) {
      throw new Error("Enter a valid 12/18/24-word BIP39 seed phrase");
    }
    return seedRootFromMnemonic(phrase, passphrase);
  }

  async function derive() {
    setBusy(true);
    onReset();
    try {
      const r = root();
      onRoot(r);
      const addrs = deriveSeedAddresses(r, count, accountIndex, chain, 0);
      setLoaded(`${addrs.length} address${addrs.length === 1 ? "" : "es"} from m/44'/3'/${accountIndex}'/${chain}`);
      let failed = 0;
      await Promise.all(
        addrs.map(async (a) => {
          try {
            onFound(a, await getAddressStats(a.address));
          } catch {
            failed++;
            onFound(a, { address: a.address, confirmed: 0, unconfirmed: 0, txCount: 0 });
          }
        }),
      );
      if (failed > 0) {
        toast.error(
          `${failed} address${failed === 1 ? "" : "es"} couldn't be checked — a balance shown as 0 may be wrong. Load again.`,
        );
      } else {
        toast.success("Seed addresses loaded");
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function deepScan() {
    setScanning(true);
    onReset();
    const GAP = 20;
    const MAX_ACCOUNTS = 5;
    let found = 0;
    try {
      const r = root();
      onRoot(r);
      for (let acct = 0; acct < MAX_ACCOUNTS; acct++) {
        for (const ch of [0, 1] as const) {
          let lastUsed = -1;
          let i = 0;
          while (i - lastUsed < GAP) {
            setProgress(`Scanning m/44'/3'/${acct}'/${ch}/${i}…`);
            const batch = deriveSeedAddresses(r, 5, acct, ch, i);
            const results = await Promise.all(
              batch.map(async (a) => ({ a, stats: await getAddressStatsReliable(a.address) })),
            );
            for (const { a, stats } of results) {
              const idx = Number(a.path.split("/").pop());
              if (stats.txCount > 0 || stats.confirmed > 0 || stats.unconfirmed > 0) {
                lastUsed = Math.max(lastUsed, idx);
                found++;
                onFound(a, stats);
              }
            }
            i += 5;
          }
        }
      }
      toast.success(`Seed scan complete · ${found} used address${found === 1 ? "" : "es"}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setScanning(false);
      setProgress("");
    }
  }

  function forget() {
    setPhrase("");
    setPassphrase("");
    setLoaded(null);
    onRoot(null);
    onReset();
    toast.success("Seed cleared from memory");
  }

  return (
    <Card className="mt-6 p-4 sm:p-6">
      <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
        Import seed phrase (software wallet)
      </p>
      <p className="mt-2 text-xs text-muted-foreground">
        Kept in memory in this tab only — never stored, never sent anywhere. Use a
        watch-only or low-value seed unless you fully trust this device.
      </p>

      <div className="mt-6 grid gap-4">
        <div>
          <Label htmlFor="seed" className="font-mono text-xs uppercase tracking-widest">
            BIP39 seed phrase
          </Label>
          <div className="mt-2 flex gap-2">
            <Input
              id="seed"
              type={show ? "text" : "password"}
              autoComplete="off"
              spellCheck={false}
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
              placeholder="word word word …"
              className="font-mono"
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setShow((s) => !s)}
              aria-label={show ? "Hide seed phrase" : "Show seed phrase"}
            >
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-4">
          <div>
            <Label htmlFor="pp" className="font-mono text-xs uppercase tracking-widest">
              Passphrase
            </Label>
            <Input
              id="pp"
              type="password"
              autoComplete="off"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder="optional"
              className="mt-2 font-mono"
            />
          </div>
          <div>
            <Label htmlFor="sacct" className="font-mono text-xs uppercase tracking-widest">
              Account
            </Label>
            <Input
              id="sacct"
              type="number"
              min={0}
              value={accountIndex}
              onChange={(e) => setAccountIndex(Math.max(0, Number(e.target.value) || 0))}
              className="mt-2 font-mono"
            />
          </div>
          <div>
            <Label htmlFor="schain" className="font-mono text-xs uppercase tracking-widest">
              Chain
            </Label>
            <select
              id="schain"
              value={chain}
              onChange={(e) => setChain(Number(e.target.value) === 1 ? 1 : 0)}
              className="mt-2 h-9 w-full rounded-md border border-input bg-background px-3 font-mono text-sm"
            >
              <option value={0}>Receive (0)</option>
              <option value={1}>Change (1)</option>
            </select>
          </div>
          <div>
            <Label htmlFor="scnt" className="font-mono text-xs uppercase tracking-widest">
              Addresses
            </Label>
            <Input
              id="scnt"
              type="number"
              min={1}
              max={50}
              value={count}
              onChange={(e) => setCount(Math.min(50, Math.max(1, Number(e.target.value) || 1)))}
              className="mt-2 font-mono"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={derive} disabled={busy || scanning} className="font-mono">
            {busy ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Deriving…
              </>
            ) : (
              <>
                <KeyRound className="mr-2 h-4 w-4" /> Derive from seed
              </>
            )}
          </Button>
          <Button
            onClick={deepScan}
            disabled={busy || scanning}
            variant="secondary"
            className="font-mono"
          >
            {scanning ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Scanning…
              </>
            ) : (
              <>Deep scan seed</>
            )}
          </Button>
          <Button onClick={forget} variant="ghost" className="font-mono">
            Clear seed
          </Button>
          {progress && (
            <span className="font-mono text-xs text-muted-foreground">{progress}</span>
          )}
          {!progress && loaded && (
            <span className="font-mono text-xs text-muted-foreground">{loaded}</span>
          )}
        </div>
      </div>
    </Card>
  );
}
