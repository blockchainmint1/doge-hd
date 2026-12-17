import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getAddressStats, type AddrStats } from "@/lib/doge/explorer";
import { importPrivateKey, type ImportedPrivateKey } from "@/lib/doge/private-key";

export function PrivateKeyPanel({ activeKey, onImport, onStats, onError, onClear }: {
  activeKey: ImportedPrivateKey | null;
  onImport: (key: ImportedPrivateKey) => void;
  onStats: (address: string, stats: AddrStats) => void;
  onError: (address: string) => void;
  onClear: () => void;
}) {
  const [value, setValue] = useState("");
  const [compressed, setCompressed] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);

  async function load() {
    setError("");
    let key: ImportedPrivateKey;
    try { key = importPrivateKey(value, compressed); }
    catch (e) { setError(e instanceof Error ? e.message : "Invalid private key."); return; }
    const request = ++generation.current;
    onImport(key);
    setValue("");
    setBusy(true);
    try {
      const stats = await getAddressStats(key.address);
      if (request === generation.current) onStats(key.address, stats);
    } catch {
      if (request === generation.current) { onError(key.address); setError("Key imported, but the balance lookup failed. Re-import to retry."); }
    } finally { if (request === generation.current) setBusy(false); }
  }

  return (
    <Card className="p-4 sm:p-6">
      <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Import private key (single address)</p>
      <p className="mt-2 text-xs text-muted-foreground">Kept only in this tab — never saved or sent anywhere. Refresh or clear to remove it. A private key unlocks one address, not a full recovery-phrase wallet. Use only on a trusted device; never paste your key into chat.</p>
      <div className="mt-4 space-y-4">
        <div>
          <Label htmlFor="private-key">Dogecoin private key (WIF or hex)</Label>
          <Input id="private-key" type="password" autoComplete="off" spellCheck={false} value={value} onChange={(e) => setValue(e.target.value)} className="mt-2 font-mono" />
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={compressed} onChange={(e) => setCompressed(e.target.checked)} />
          Compressed address for hex keys (WIF sets this automatically)
        </label>
        <div className="flex flex-wrap gap-3">
          <Button onClick={load} disabled={busy || !value.trim()} className="font-mono">{busy ? "Loading private-key balance…" : "Import private key"}</Button>
          <Button variant="ghost" onClick={() => { generation.current++; setValue(""); setError(""); setBusy(false); onClear(); }}>Clear private key</Button>
        </div>
        {activeKey && <p className="break-all font-mono text-sm">Imported address: {activeKey.address}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
    </Card>
  );
}