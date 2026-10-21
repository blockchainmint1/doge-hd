import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Camera, Loader2, RefreshCw, Unlink } from "lucide-react";
import {
  clearPairing,
  deriveVaultAddresses,
  loadPairing,
  parsePairing,
  savePairing,
  type VaultPairing,
} from "@/lib/vault/doge-vault";
import { PartCollector } from "@/lib/vault/qr-parts";
import { getAddressStats, type AddrStats } from "@/lib/doge/explorer";
import { QrScanDialog } from "./qr-scan-dialog";

type Addr = { path: string; address: string; publicKey: string };

export function VaultPanel({
  pairing,
  onChange,
  onReset,
  onFound,
}: {
  pairing: VaultPairing | null;
  onChange: (p: VaultPairing | null) => void;
  onReset: () => void;
  onFound: (addr: Addr, stats: AddrStats) => void;
}) {
  const [text, setText] = useState("");
  const [scanning, setScanningRaw] = useState(false);
  const [status, setStatus] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const collector = useRef(new PartCollector());
  const setScanning = (v: boolean) => {
    collector.current = new PartCollector();
    setStatus(undefined);
    setScanningRaw(v);
  };

  // Restore a saved pairing on load (read after hydration).
  useEffect(() => {
    const saved = loadPairing();
    if (saved) onChange(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function scanAddresses(p: VaultPairing) {
    setBusy(true);
    onReset();
    const GAP = 20;
    let found = 0;
    try {
      for (const chain of [0, 1] as const) {
        let lastUsed = -1;
        let next = 0;
        while (next - lastUsed <= GAP) {
          setProgress(`Checking ${chain === 0 ? "receive" : "change"} addresses ${next}–${next + 9}…`);
          const batch = deriveVaultAddresses(p, chain, next, 10);
          const results = await Promise.all(
            batch.map(async (a) => {
              try {
                return { a, s: await getAddressStats(a.address) };
              } catch {
                return { a, s: { address: a.address, confirmed: 0, unconfirmed: 0, txCount: 0 } as AddrStats };
              }
            }),
          );
          results.forEach(({ a, s }, i) => {
            const used = s.txCount > 0 || s.confirmed > 0 || s.unconfirmed > 0;
            if (used || (chain === 0 && next + i < 20)) {
              onFound(a, s);
              if (used) {
                lastUsed = next + i;
                found++;
              }
            }
          });
          next += 10;
        }
      }
      toast.success(`Vault scan complete · ${found} used address${found === 1 ? "" : "es"}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  function accept(raw: string) {
    try {
      const p = parsePairing(raw);
      savePairing(p);
      onChange(p);
      setText("");
      setScanning(false);
      toast.success("HME Vault paired (watch-only)");
      void scanAddresses(p);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Invalid pairing code");
    }
  }

  if (pairing) {
    return (
      <Card className="p-4 sm:p-6">
        <div className="font-mono text-xs uppercase tracking-widest text-primary">HME Vault paired</div>
        <p className="mt-2 text-xs text-muted-foreground">
          Watch-only · fingerprint <span className="font-mono text-foreground">{pairing.fp}</span> · account 0 ·
          m/44'/3'/0'. Spending is signed on your Vault phone by QR.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => scanAddresses(pairing)} disabled={busy} className="font-mono text-xs">
            {busy ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <RefreshCw className="mr-1 h-3 w-3" />}
            Load Vault balances
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="font-mono text-xs"
            disabled={busy}
            onClick={() => { clearPairing(); onChange(null); onReset(); }}
          >
            <Unlink className="mr-1 h-3 w-3" /> Unpair
          </Button>
        </div>
        {progress && <p className="mt-3 font-mono text-xs text-muted-foreground">{progress}</p>}
      </Card>
    );
  }

  return (
    <Card className="p-4 sm:p-6">
      <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Pair HME Vault</div>
      <p className="mt-2 text-xs text-muted-foreground">
        On your Vault phone open the seed → <b>Show addresses &amp; watch-only QR</b> → “Pair with online
        wallet”. Scan it here. Only public keys are shared — they can't spend, but they do reveal your
        history, so keep them private.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => setScanning(true)} className="font-mono">
          <Camera className="mr-2 h-4 w-4" /> Scan pairing QR
        </Button>
      </div>
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder='…or paste the pairing code {"hmvault":1,…}'
        className="mt-4 font-mono text-xs"
        rows={3}
      />
      {text.trim() && (
        <Button size="sm" variant="secondary" className="mt-2 font-mono text-xs" onClick={() => accept(text)}>
          Pair
        </Button>
      )}
      <QrScanDialog
        open={scanning}
        title="Scan Vault pairing QR"
        onClose={() => setScanning(false)}
        status={status}
        onScan={(t) => {
          try {
            const full = collector.current.add(t.trim());
            if (full === null) {
              const p = collector.current.progress;
              setStatus(`Got part ${p.have} of ${p.total} — keep scanning…`);
              return;
            }
            if (full.trim().startsWith("{")) accept(full);
            else setStatus("Read a QR, but it isn't a Vault pairing code. Use “Pair with online wallet”.");
          } catch (e) {
            collector.current = new PartCollector();
            setStatus(e instanceof Error ? e.message : "Couldn't read that QR");
          }
        }}
      />
    </Card>
  );
}
