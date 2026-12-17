import { useEffect, useMemo, useRef, useState } from "react";
import type { HDKey } from "@scure/bip32";
import { toast } from "sonner";
import { ExternalLink, Layers, Loader2, Square } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  MATURITY_CONFS,
  formatDoge,
  getFeeRateDogePerKb,
  getRawTx,
  getUtxos,
  pushTx,
  rememberRawTx,
  txExplorerUrl,
} from "@/lib/doge/explorer";
import { signDogeTransaction } from "@/lib/doge/ledger-btc";
import { signWithPrivateKey, type ImportedPrivateKey } from "@/lib/doge/private-key";
import { signWithSeed } from "@/lib/doge/seed";
import { verifyCoins } from "@/lib/doge/verify-coins";
import {
  DUST_KOINU,
  MAX_FEE_PER_KB,
  addressToScriptHex,
  feeFor,
  parseFeePerKb,
  serializeOutputs,
  type Utxo,
} from "@/lib/doge/tx";
import type { SendSource } from "./send-panel";

type Done = { txid: string; inputs: number; value: number };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function ConsolidatePanel({
  sources,
  seedRoot,
  privateKey,
}: {
  sources: SendSource[];
  seedRoot?: HDKey | null;
  privateKey?: ImportedPrivateKey | null;
}) {
  const sorted = useMemo(
    () => [...sources].sort((a, b) => b.confirmed - a.confirmed),
    [sources],
  );
  const [dest, setDest] = useState<string>("");
  const [batch, setBatch] = useState(seedRoot || privateKey ? "100" : "25");
  const [feeDoge, setFeeDoge] = useState("1");
  const [running, setRunning] = useState(false);

  // Pre-fill the fee with the node's own recommendation (unless the user
  // already typed something).
  useEffect(() => {
    let cancelled = false;
    getFeeRateDogePerKb().then((rate) => {
      if (cancelled || !rate || rate * 1e8 > MAX_FEE_PER_KB) return;
      setFeeDoge((cur) => (cur === "1" || cur === "" ? String(rate) : cur));
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const [status, setStatus] = useState("");
  const [done, setDone] = useState<Done[]>([]);
  const stopRef = useRef(false);

  const target = sorted.find((s) => s.address === dest) ?? sorted[0];

  async function signBatch(inputs: Utxo[], outputs: { scriptHex: string; value: number }[]) {
    if (privateKey) return signWithPrivateKey({ key: privateKey, inputs, outputs });
    if (seedRoot) return signWithSeed({ root: seedRoot, inputs, outputs });
    const ledgerInputs = [];
    for (let i = 0; i < inputs.length; i++) {
      setStatus(`Fetching parent transactions ${i + 1}/${inputs.length}…`);
      const rawTxHex = await getRawTx(inputs[i].txid);
      ledgerInputs.push({
        rawTxHex,
        vout: inputs[i].vout,
        path: inputs[i].path.replace(/^m\//, ""),
      });
      await sleep(300);
    }
    setStatus("Confirm on your Ledger…");
    return signDogeTransaction({
      inputs: ledgerInputs,
      outputScriptHex: serializeOutputs(outputs),
    });
  }

  async function run() {
    if (!target) return;
    stopRef.current = false;
    setRunning(true);
    setDone([]);
    const size = Math.max(2, Math.min(200, Math.floor(Number(batch) || 25)));
    try {
      const feePerKb = parseFeePerKb(feeDoge);
      const destScript = addressToScriptHex(target.address);
      setStatus("Gathering coins…");
      let pool: Utxo[] = [];
      let held = 0;
      for (const s of sorted) {
        for (const u of await getUtxos(s.address)) {
          if (u.coinbase && u.confirmations !== undefined && u.confirmations < MATURITY_CONFS) {
            held++;
            continue;
          }
          pool.push({ ...u, path: s.path });
        }
      }
      if (held) toast.info(`Skipping ${held} payout${held === 1 ? "" : "s"} still maturing (~4h).`);

      // Smallest first: that's where the clutter is.
      pool.sort((a, b) => a.value - b.value);
      const results: Done[] = [];
      let round = 1;

      while (pool.length > 1 && !stopRef.current) {
        const next: Utxo[] = [];
        const batches = Math.ceil(pool.length / size);
        for (let b = 0; b < batches && !stopRef.current; b++) {
          const inputs = pool.slice(b * size, (b + 1) * size);
          if (inputs.length < 2) {
            next.push(...inputs);
            continue;
          }
          const total = inputs.reduce((s, u) => s + u.value, 0);
          const fee = feeFor(inputs.length, 1, feePerKb, privateKey && !privateKey.compressed ? 180 : 148);
          if (total - fee < DUST_KOINU) continue;
          const outputs = [{ scriptHex: destScript, value: total - fee }];

          setStatus(`Round ${round} · batch ${b + 1}/${batches} · checking ${inputs.length} coins…`);
          await verifyCoins(inputs);
          setStatus(`Round ${round} · batch ${b + 1}/${batches} · signing ${inputs.length} coins…`);
          const hex = await signBatch(inputs, outputs);
          setStatus(`Round ${round} · batch ${b + 1}/${batches} · broadcasting…`);
          const txid = await pushTx(hex);
          rememberRawTx(txid, hex);

          const d = { txid, inputs: inputs.length, value: total - fee };
          results.push(d);
          setDone([...results]);
          // The new lump is a normal (non-mined) output, so it can be spent right away.
          next.push({ txid, vout: 0, value: total - fee, address: target.address, path: target.path });
          await sleep(seedRoot || privateKey ? 800 : 300);
        }
        if (next.length >= pool.length) break; // nothing merged — avoid looping forever
        pool = next;
        round++;
      }

      setStatus(
        stopRef.current
          ? "Stopped. Anything already broadcast is on its way."
          : `Done — your coins are now in ${pool.length || 1} output${pool.length > 1 ? "s" : ""} at ${target.address}.`,
      );
      toast.success("Consolidation finished");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setStatus(`Stopped: ${msg}`);
      toast.error(`Consolidation stopped: ${msg}`);
    } finally {
      setRunning(false);
    }
  }

  if (sorted.length === 0) return null;

  const totalFee = done.length;
  return (
    <Card className="mt-6 p-4 sm:p-6">
      <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
        Consolidate coins
      </p>
      <p className="mt-2 text-sm text-muted-foreground">
        Rolls all your small mining payouts into one big coin, batch after batch, so future
        sends are quick and cheap. Each batch costs a small network fee (about 1 DOGE per 7
        coins merged).
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-3">
          <Label className="font-mono text-xs uppercase tracking-widest">Collect into</Label>
          <select
            value={target?.address}
            onChange={(e) => setDest(e.target.value)}
            disabled={running}
            className="mt-2 w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-sm"
          >
            {sorted.map((s) => (
              <option key={s.path} value={s.address}>
                {s.path} · {s.address} · {formatDoge(s.confirmed)} DOGE
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="cbatch" className="font-mono text-xs uppercase tracking-widest">
            Coins per batch
          </Label>
          <Input
            id="cbatch"
            value={batch}
            disabled={running}
            onChange={(e) => setBatch(e.target.value)}
            className="mt-2 font-mono"
          />
        </div>
        <div>
          <Label htmlFor="cfee" className="font-mono text-xs uppercase tracking-widest">
            Fee (DOGE per kB)
          </Label>
          <Input
            id="cfee"
            value={feeDoge}
            disabled={running}
            onChange={(e) => setFeeDoge(e.target.value)}
            className="mt-2 font-mono"
          />
        </div>
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        {privateKey
          ? "Private-key mode: runs hands-free until finished. Keep this tab open."
          : seedRoot
          ? "Seed mode: runs hands-free until finished. Keep this tab open."
          : "Ledger mode: you'll approve each batch on your device. Keep this tab open."}
      </p>

      <div className="mt-4 flex flex-wrap gap-3">
        <Button onClick={run} disabled={running} className="font-mono">
          {running ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Consolidating…
            </>
          ) : (
            <>
              <Layers className="mr-2 h-4 w-4" /> Consolidate everything
            </>
          )}
        </Button>
        {running && (
          <Button
            variant="outline"
            onClick={() => {
              stopRef.current = true;
            }}
            className="font-mono"
          >
            <Square className="mr-2 h-4 w-4" /> Stop after this batch
          </Button>
        )}
      </div>

      {status && <p className="mt-4 font-mono text-sm">{status}</p>}

      {totalFee > 0 && (
        <ul className="mt-4 space-y-2">
          {done.map((d) => (
            <li
              key={d.txid}
              className="flex flex-wrap items-center justify-between gap-2 rounded border border-border p-3 font-mono text-xs"
            >
              <span>
                {d.inputs} coins → {formatDoge(d.value)} DOGE
              </span>
              <a
                href={txExplorerUrl(d.txid)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center break-all hover:underline"
              >
                <ExternalLink className="mr-1 h-3 w-3" /> {d.txid.slice(0, 16)}…
              </a>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
