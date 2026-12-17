import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { ExternalLink, Loader2, ScanLine, Send } from "lucide-react";
import { buildVaultPsbt, verifySignedTx, type PreparedVaultSend, type VaultPairing } from "@/lib/vault/doge-vault";
import { PartCollector } from "@/lib/vault/qr-parts";
import { AnimatedQr } from "@/components/vault/animated-qr";
import { QrScanDialog } from "@/components/vault/qr-scan-dialog";

import type { HDKey } from "@scure/bip32";
import { MATURITY_CONFS, formatDoge, getUtxos, getRawTx, getFeeRateDogePerKb, pushTx, txExplorerUrl } from "@/lib/doge/explorer";
import { signDogeTransaction } from "@/lib/doge/ledger-btc";
import { signWithPrivateKey, type ImportedPrivateKey } from "@/lib/doge/private-key";
import { signWithSeed } from "@/lib/doge/seed";
import { verifyCoins } from "@/lib/doge/verify-coins";
import {
  MAX_FEE_PER_KB,
  addressToScriptHex,
  dogeToKoinu,
  isValidDogeAddress,
  parseFeePerKb,
  selectCoins,
  serializeOutputs,
  type Selection,
  type TxOutput,
  type Utxo,
} from "@/lib/doge/tx";

export type SendSource = {
  address: string;
  path: string; // m/44'/3'/a'/c/i
  confirmed: number;
};

type Draft = Selection & {
  outputScriptHex: string;
  outputs: (TxOutput & { address: string })[];
  changeAddress?: string;
};

export function SendPanel({
  sources,
  seedRoot,
  privateKey,
  vault,
}: {
  sources: SendSource[];
  seedRoot?: HDKey | null;
  privateKey?: ImportedPrivateKey | null;
  vault?: VaultPairing | null;
}) {
  const [prepared, setPrepared] = useState<PreparedVaultSend | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanStatus, setScanStatus] = useState("");
  const collector = useRef(new PartCollector());
  const fundable = useMemo(
    () => sources.filter((s) => s.confirmed > 0),
    [sources],
  );

  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [sendMax, setSendMax] = useState(false);
  const [feeDoge, setFeeDoge] = useState("1");
  const [maxInputs, setMaxInputs] = useState("25");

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
  const [building, setBuilding] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [txid, setTxid] = useState<string | null>(null);

  // A reviewed draft is only valid for the form it was built from. Any edit
  // discards it, so what gets signed is always what the review shows.
  useEffect(() => {
    setDraft(null);
    setPrepared(null);
  }, [to, amount, sendMax, feeDoge, maxInputs, selected]);

  const chosen = useMemo(() => {
    const explicit = fundable.filter((s) => selected[s.address]);
    return explicit.length > 0 ? explicit : fundable;
  }, [fundable, selected]);

  const chosenTotal = useMemo(
    () => chosen.reduce((s, r) => s + r.confirmed, 0),
    [chosen],
  );

  function feePerKb(): number {
    return parseFeePerKb(feeDoge);
  }

  async function build() {
    setBuilding(true);
    setDraft(null);
    setPrepared(null);
    setTxid(null);
    try {
      if (!isValidDogeAddress(to)) throw new Error("Enter a valid Dogecoin address");
      if (chosen.length === 0) throw new Error("No funded addresses selected");

      const wanted = sendMax ? 0 : dogeToKoinu(amount);

      const utxos: Utxo[] = [];
      let heldBack = 0;
      let heldValue = 0;
      for (const s of chosen) {
        const found = await getUtxos(s.address);
        for (const u of found) {
          // Unknown confirmations (fallback source) are treated as ready.
          if (u.coinbase && u.confirmations !== undefined && u.confirmations < MATURITY_CONFS) {
            heldBack++;
            heldValue += u.value;
            continue;
          }
          utxos.push({ ...u, path: s.path });
        }
      }
      if (heldBack > 0) {
        toast.info(
          `Holding back ${heldBack} new payout${heldBack === 1 ? "" : "s"} (${formatDoge(heldValue)} DOGE) — mined coins need ${MATURITY_CONFS} confirmations (~4 hours) before they can be spent.`,
        );
      }
      if (utxos.length === 0) throw new Error("No coins are ready to spend yet — new mining payouts need about 4 hours.");

      const cap = Math.max(1, Math.min(200, Math.floor(Number(maxInputs) || 25)));
      const pool = [...utxos].sort((a, b) => b.value - a.value).slice(0, cap);
      if (utxos.length > cap) {
        toast.info(
          `Using the ${cap} largest of ${utxos.length} outputs. Send again to move the rest.`,
        );
      }
      const sel = selectCoins(pool, wanted, feePerKb(), sendMax, privateKey && !privateKey.compressed ? 180 : 148);

      // Prove every chosen coin against its parent transaction before anything is signed.
      await verifyCoins(sel.inputs);

      // Change returns to the address that funded the largest input.
      const changeSource = sel.inputs[0];
      const outputs = [{ address: to.trim(), scriptHex: addressToScriptHex(to), value: sel.amount }];
      if (sel.change > 0) {
        outputs.push({
          address: changeSource.address,
          scriptHex: addressToScriptHex(changeSource.address),
          value: sel.change,
        });
      }

      setDraft({
        ...sel,
        outputs,
        outputScriptHex: serializeOutputs(outputs),
        changeAddress: sel.change > 0 ? changeSource.address : undefined,
      });
      toast.success(`Draft ready · ${sel.inputs.length} input${sel.inputs.length === 1 ? "" : "s"}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBuilding(false);
    }
  }

  async function signAndSend() {
    if (!draft) return;
    setSending(true);
    try {
      let signed: string;

      if (vault) {
        const tid = toast.loading(`Preparing Vault QR 0/${draft.inputs.length}…`);
        try {
          const p = await buildVaultPsbt({
            pairing: vault,
            inputs: draft.inputs,
            outputs: draft.outputs,
            onProgress: (d, t) => toast.loading(`Preparing Vault QR ${d}/${t}…`, { id: tid }),
          });
          setPrepared(p);
        } finally {
          toast.dismiss(tid);
        }
        return;
      }

      if (privateKey) {
        toast.info("Signing locally with your private key…");
        signed = signWithPrivateKey({ key: privateKey, inputs: draft.inputs, outputs: draft.outputs });
      } else if (seedRoot) {
        toast.info("Signing locally with your seed…");
        signed = signWithSeed({
          root: seedRoot,
          inputs: draft.inputs,
          outputs: draft.outputs,
        });
      } else {
        const inputs = [];
        const tid = toast.loading(`Fetching parent transactions 0/${draft.inputs.length}…`);
        try {
          for (let i = 0; i < draft.inputs.length; i++) {
            const u = draft.inputs[i];
            const rawTxHex = await getRawTx(u.txid);
            inputs.push({ rawTxHex, vout: u.vout, path: u.path.replace(/^m\//, "") });
            toast.loading(`Fetching parent transactions ${i + 1}/${draft.inputs.length}…`, { id: tid });
            await new Promise((r) => setTimeout(r, 400));
          }
        } finally {
          toast.dismiss(tid);
        }

        toast.info("Confirm each input on your Ledger…");
        const changeUtxo = draft.inputs[0];
        signed = await signDogeTransaction({
          inputs,
          outputScriptHex: draft.outputScriptHex,
          changePath: draft.change > 0 ? changeUtxo.path.replace(/^m\//, "") : undefined,
        });
      }


      toast.info("Broadcasting…");
      const id = await pushTx(signed);
      setTxid(id);
      setDraft(null);
      toast.success("Transaction broadcast");
    } catch (e) {
      toast.error(`Send failed: ${e instanceof Error ? e.message : String(e)}`);
      // eslint-disable-next-line no-console
      console.error("[doge-send]", e);
    } finally {
      setSending(false);
    }
  }

  async function onSignedScan(code: string) {
    if (!prepared || sending) return;
    try {
      const full = collector.current.add(code.trim());
      if (full === null) {
        const { have, total } = collector.current.progress;
        setScanStatus(`Got part ${have} of ${total} — keep scanning…`);
        return;
      }
      const { hex } = verifySignedTx(full, prepared);
      setScanOpen(false);
      setSending(true);
      const id = await pushTx(hex);
      setTxid(id);
      setPrepared(null);
      setDraft(null);
      toast.success("Transaction broadcast");
    } catch (e) {
      collector.current = new PartCollector();
      setScanStatus("");
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  }

  if (fundable.length === 0) {
    return (
      <Card className="mt-6 p-4 sm:p-6">
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
          Send
        </p>
        <p className="mt-3 text-sm text-muted-foreground">
          Connect your Ledger or run a deep scan first — sending needs at least one
          funded address.
        </p>
      </Card>
    );
  }

  return (
    <Card className="mt-6 p-4 sm:p-6">
      <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
        Send DOGE
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Label htmlFor="to" className="font-mono text-xs uppercase tracking-widest">
            Recipient address
          </Label>
          <Input
            id="to"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="D…"
            className="mt-2 break-all font-mono"
          />
        </div>

        <div>
          <Label htmlFor="amt" className="font-mono text-xs uppercase tracking-widest">
            Amount (DOGE)
          </Label>
          <Input
            id="amt"
            value={amount}
            disabled={sendMax}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            className="mt-2 font-mono"
          />
          <label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
            <Checkbox
              checked={sendMax}
              onCheckedChange={(v) => setSendMax(v === true)}
            />
            Send everything (minus fee)
          </label>
        </div>

        <div>
          <Label htmlFor="fee" className="font-mono text-xs uppercase tracking-widest">
            Fee (DOGE per kB)
          </Label>
          <Input
            id="fee"
            value={feeDoge}
            onChange={(e) => setFeeDoge(e.target.value)}
            className="mt-2 font-mono"
          />
          <p className="mt-2 text-xs text-muted-foreground">
            Pre-filled from the node's estimate. Capped at 10 DOGE/kB.
          </p>
        </div>

        <div>
          <Label htmlFor="maxin" className="font-mono text-xs uppercase tracking-widest">
            Max inputs per transaction
          </Label>
          <Input
            id="maxin"
            value={maxInputs}
            onChange={(e) => setMaxInputs(e.target.value)}
            className="mt-2 font-mono"
          />
          <p className="mt-2 text-xs text-muted-foreground">
            Lumps up to this many mining payouts into one send (largest first). 25 is a safe batch; repeat to sweep the rest.
          </p>
        </div>
      </div>

      <div className="mt-6 border-t border-border/60 pt-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            Spend from
          </p>
          <p className="font-mono text-xs text-muted-foreground">
            {formatDoge(chosenTotal)} DOGE selected
          </p>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Leave all unchecked to spend from every funded address.
        </p>
        <div className="mt-3 space-y-2">
          {fundable.map((s) => (
            <label
              key={s.path}
              className="flex items-start gap-3 rounded border border-border p-3"
            >
              <Checkbox
                checked={!!selected[s.address]}
                onCheckedChange={(v) =>
                  setSelected((p) => ({ ...p, [s.address]: v === true }))
                }
                className="mt-0.5"
              />
              <span className="min-w-0 flex-1">
                <span className="block font-mono text-xs text-muted-foreground">
                  {s.path}
                </span>
                <span className="block break-all font-mono text-sm">{s.address}</span>
              </span>
              <span className="whitespace-nowrap font-mono text-sm">
                {formatDoge(s.confirmed)}
              </span>
            </label>
          ))}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <Button onClick={build} disabled={building || sending} className="font-mono">
          {building ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Building…
            </>
          ) : (
            <>Review transaction</>
          )}
        </Button>
      </div>

      {draft && (
        <div className="mt-6 rounded border border-border bg-muted/20 p-4">
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            Review
          </p>
          <dl className="mt-3 space-y-2 font-mono text-sm">
            <div className="flex flex-wrap justify-between gap-2">
              <dt className="text-muted-foreground">To</dt>
              <dd className="break-all text-right">{draft.outputs[0].address}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Amount</dt>
              <dd>{formatDoge(draft.amount)} DOGE</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Network fee</dt>
              <dd>{formatDoge(draft.fee)} DOGE</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Inputs</dt>
              <dd>{draft.inputs.length}</dd>
            </div>
            {draft.changeAddress && (
              <div className="flex flex-wrap justify-between gap-2">
                <dt className="text-muted-foreground">
                  Change ({formatDoge(draft.change)} DOGE)
                </dt>
                <dd className="break-all text-right">{draft.changeAddress}</dd>
              </div>
            )}
          </dl>
          {prepared ? (
            <div className="mt-4 border-t border-border/60 pt-4">
              <p className="font-mono text-xs uppercase tracking-widest text-primary">Sign on HME Vault</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-muted-foreground">
                <li>On your Vault phone open <b>Sign</b>, choose <b>Dogecoin (DOGE)</b>, and scan this QR.</li>
                <li>Check the amount and address on the Vault, then approve.</li>
                <li>Click <b>Scan signed transaction</b> below and scan the QR the Vault shows.</li>
              </ol>
              <div className="mt-4 flex justify-center">
                <AnimatedQr text={prepared.psbtBase64} />
              </div>
              <Button
                className="mt-4 font-mono"
                disabled={sending}
                onClick={() => { collector.current = new PartCollector(); setScanStatus(""); setScanOpen(true); }}
              >
                {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ScanLine className="mr-2 h-4 w-4" />}
                {sending ? "Broadcasting…" : "Scan signed transaction"}
              </Button>
              <QrScanDialog
                open={scanOpen}
                title="Scan signed transaction"
                status={scanStatus || undefined}
                onClose={() => setScanOpen(false)}
                onScan={onSignedScan}
              />
            </div>
          ) : (<>
          <p className="mt-3 text-xs text-muted-foreground">
            {vault
              ? "We'll show a QR for your HME Vault to sign offline. Nothing is broadcast until we've checked the signed result."
              : privateKey
              ? "Signed locally with the imported private key — no device confirmation needed."
              : seedRoot
              ? "Signed locally with the imported seed — no device confirmation needed."
              : "Your Ledger will ask you to confirm the amount and recipient. Each input is signed separately, so a multi-input send takes several confirmations."}
          </p>
          <Button
            onClick={signAndSend}
            disabled={sending}
            className="mt-4 font-mono"
          >
            {sending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Signing…
              </>
            ) : (
              <>
                <Send className="mr-2 h-4 w-4" />{" "}
                {vault ? "Create Vault QR" : privateKey ? "Sign with private key & broadcast" : seedRoot ? "Sign with seed & broadcast" : "Sign on Ledger & broadcast"}
              </>
            )}
          </Button>
          </>)}
        </div>
      )}

      {txid && (
        <div className="mt-6 rounded border border-border p-4">
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            Broadcast
          </p>
          <p className="mt-2 break-all font-mono text-sm">{txid}</p>
          <a
            href={txExplorerUrl(txid)}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex items-center rounded-md border border-input bg-background px-2.5 py-1 font-mono text-xs transition-colors hover:bg-accent"
          >
            <ExternalLink className="mr-1 h-3 w-3" /> View on explorer
          </a>
        </div>
      )}
    </Card>
  );
}
