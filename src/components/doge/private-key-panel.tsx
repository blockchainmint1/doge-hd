import { useRef, useState } from "react";
import { Camera } from "lucide-react";
import { QrScanDialog } from "@/components/vault/qr-scan-dialog";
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
  const [showKey, setShowKey] = useState(false);
  const [compressed, setCompressed] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState("");
  const generation = useRef(0);

  async function load() {
    setError("");
    let key: ImportedPrivateKey;
    try { key = importPrivateKey(value, compressed); }
    catch (e) { setError(e instanceof Error ? e.message : "Invalid private key."); return; }
    const request = ++generation.current;
    onImport(key);
    setValue("");
    setShowKey(false);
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
          <div className="mt-2 flex items-center gap-2">
            <Input id="private-key" type={showKey ? "text" : "password"} autoComplete="off" spellCheck={false} value={value} onChange={(e) => { setValue(e.target.value); if (!e.target.value) setShowKey(false); }} className="min-w-0 font-mono" />
            <Button type="button" variant="outline" className="shrink-0" aria-controls="private-key" aria-pressed={showKey} disabled={!value} onClick={() => setShowKey((shown) => !shown)}>{showKey ? "Hide private key" : "Show private key"}</Button>
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={compressed} onChange={(e) => setCompressed(e.target.checked)} />
          Compressed address for hex keys (WIF sets this automatically)
        </label>
        <div className="flex flex-wrap gap-3">
          <Button onClick={load} disabled={busy || !value.trim()} className="font-mono">{busy ? "Loading private-key balance…" : "Import private key"}</Button>
          <Button variant="outline" disabled={busy} onClick={() => { setScanStatus(""); setScanning(true); }} className="font-mono"><Camera className="mr-2 h-4 w-4" aria-hidden="true" />Scan private-key QR</Button>
          <Button variant="ghost" onClick={() => { generation.current++; setValue(""); setShowKey(false); setError(""); setBusy(false); onClear(); }}>Clear private key</Button>
        </div>
        <p className="text-xs text-muted-foreground">Scan a QR containing a Dogecoin WIF or hex private key, then click Import private key. Camera scanning happens on this device only.</p>
        {activeKey && <p className="break-all font-mono text-sm">Imported address: {activeKey.address}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
      <QrScanDialog
        open={scanning}
        title="Scan private-key QR"
        status={scanStatus || "Point the camera at a Dogecoin private-key QR (WIF or hex)."}
        onClose={() => { setScanning(false); setScanStatus(""); }}
        onScan={(text) => {
          const keyText = text.trim();
          try { importPrivateKey(keyText, compressed); }
          catch { setScanStatus("This QR is not a valid Dogecoin private key. Scan a WIF or hex key, not an address or recovery phrase."); return; }
          setValue(keyText);
          setShowKey(false);
          setError("");
          setScanning(false);
          setScanStatus("");
        }}
      />
    </Card>
  );
}