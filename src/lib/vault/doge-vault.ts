/**
 * HME Vault (offline signer) support for Dogecoin.
 *
 * Pairing QR: {"hmvault":1,"fp":"73c5da0a","doge":{"44":"xpub…"}, …}
 * — account 0 at m/44'/3'/0' (P2PKH only). We store public keys only.
 *
 * Spending: build an UNSIGNED PSBT with full bip32Derivation on every input
 * and on change, plus nonWitnessUtxo (full parent tx) for each P2PKH input.
 * Vault signs offline and returns raw hex by QR; we verify outputs before
 * broadcasting. No private keys ever touch this app.
 */
import { HDKey } from "@scure/bip32";
import { payments, Psbt, Transaction, type Network } from "bitcoinjs-lib";
import { pubkeyToAddress } from "@/lib/doge/seed";
import { getRawTx } from "@/lib/doge/explorer";
import type { TxOutput, Utxo } from "@/lib/doge/tx";

export const DOGE_NETWORK: Network = {
  messagePrefix: "\x19Dogecoin Signed Message:\n",
  bech32: "",
  bip32: { public: 0x02facafd, private: 0x02fac398 },
  pubKeyHash: 0x1e,
  scriptHash: 0x16,
  wif: 0x9e,
};

export type VaultPairing = { v: 1; fp: string; xpub: string; pairedAt: number };

const XPUB_RE = /^[a-z]pub[1-9A-HJ-NP-Za-km-z]{20,200}$/i;
const STORE = "doge.vault-pairing.v1";

function parseXpub(x: string): HDKey {
  try {
    return HDKey.fromExtendedKey(x);
  } catch {
    // Some exporters use the Dogecoin dgub header.
    return HDKey.fromExtendedKey(x, DOGE_NETWORK.bip32);
  }
}

export function parsePairing(text: string): VaultPairing {
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(text.trim());
  } catch {
    throw new Error("That QR code isn't a Vault pairing code.");
  }
  if (!o || typeof o !== "object" || o.hmvault !== 1)
    throw new Error("That QR code isn't a Vault pairing code.");
  const fp = typeof o.fp === "string" ? o.fp.toLowerCase() : "";
  if (!/^[0-9a-f]{8}$/.test(fp)) throw new Error("Pairing code is missing the wallet fingerprint.");
  const entry = o.doge as Record<string, unknown> | undefined;
  const x = entry?.["44"];
  if (typeof x !== "string") throw new Error("Pairing code has no Dogecoin key. Update your HME Vault and try again.");
  if (!XPUB_RE.test(x)) throw new Error("Pairing code has an invalid Dogecoin key.");
  parseXpub(x);
  return { v: 1, fp, xpub: x, pairedAt: Date.now() };
}

export function savePairing(p: VaultPairing) {
  try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* noop */ }
}
export function loadPairing(): VaultPairing | null {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return null;
    const p = JSON.parse(raw) as VaultPairing;
    return p?.v === 1 && typeof p.xpub === "string" ? p : null;
  } catch {
    return null;
  }
}
export function clearPairing() {
  try { localStorage.removeItem(STORE); } catch { /* noop */ }
}

const toHex = (b: Uint8Array) => Array.from(b).map((x) => x.toString(16).padStart(2, "0")).join("");
function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function vaultPath(chain: 0 | 1, index: number) {
  return `m/44'/3'/0'/${chain}/${index}`;
}

export function deriveVaultKey(p: VaultPairing, chain: 0 | 1, index: number) {
  const node = parseXpub(p.xpub).deriveChild(chain).deriveChild(index);
  if (!node.publicKey) throw new Error("Derivation failed");
  return { path: vaultPath(chain, index), address: pubkeyToAddress(node.publicKey), pubkey: node.publicKey };
}

export function deriveVaultAddresses(p: VaultPairing, chain: 0 | 1, start: number, count: number) {
  const out: { path: string; address: string; publicKey: string }[] = [];
  for (let i = start; i < start + count; i++) {
    const k = deriveVaultKey(p, chain, i);
    out.push({ path: k.path, address: k.address, publicKey: toHex(k.pubkey) });
  }
  return out;
}

function parsePath(path: string): { chain: 0 | 1; index: number } {
  const m = /^m\/44'\/3'\/0'\/([01])\/(\d+)$/.exec(path);
  if (!m) throw new Error(`HME Vault only signs account 0 (got ${path}).`);
  return { chain: Number(m[1]) as 0 | 1, index: Number(m[2]) };
}

export type PreparedVaultSend = {
  psbtBase64: string;
  outputs: { address: string; value: number }[];
  inputs: number;
  /** Exactly which coins the Vault was asked to spend, as "txid:vout". */
  spends: string[];
};

/** Build an unsigned PSBT from an already-selected draft. */
export async function buildVaultPsbt(params: {
  pairing: VaultPairing;
  inputs: Utxo[];
  outputs: (TxOutput & { address: string })[];
  onProgress?: (done: number, total: number) => void;
}): Promise<PreparedVaultSend> {
  const { pairing, inputs, outputs } = params;
  const fp = hexToBytes(pairing.fp);
  const psbt = new Psbt({ network: DOGE_NETWORK, maximumFeeRate: 100_000_000 });
  for (let i = 0; i < inputs.length; i++) {
    const u = inputs[i];
    const { chain, index } = parsePath(u.path);
    const k = deriveVaultKey(pairing, chain, index);
    if (k.address !== u.address) throw new Error("This coin doesn't belong to the paired Vault.");
    psbt.addInput({
      hash: u.txid,
      index: u.vout,
      nonWitnessUtxo: hexToBytes(await getRawTx(u.txid)),
      bip32Derivation: [{ masterFingerprint: fp, path: k.path, pubkey: k.pubkey }],
    });
    params.onProgress?.(i + 1, inputs.length);
  }
  for (const o of outputs) {
    const out: Parameters<typeof psbt.addOutput>[0] = { address: o.address, value: BigInt(o.value) };
    // Change back to our own address carries derivation so the Vault recognises it.
    const own = inputs.find((u) => u.address === o.address);
    if (own) {
      const k = deriveVaultKey(pairing, parsePath(own.path).chain, parsePath(own.path).index);
      (out as { bip32Derivation?: unknown }).bip32Derivation = [
        { masterFingerprint: fp, path: k.path, pubkey: k.pubkey },
      ];
    }
    psbt.addOutput(out);
  }
  return {
    psbtBase64: psbt.toBase64(),
    outputs: outputs.map((o) => ({ address: o.address, value: o.value })),
    inputs: inputs.length,
    spends: inputs.map((u) => `${u.txid.toLowerCase()}:${u.vout}`),
  };
}

function outAddress(script: Uint8Array): string | undefined {
  for (const f of [payments.p2pkh, payments.p2sh]) {
    try {
      const a = f({ output: script, network: DOGE_NETWORK }).address;
      if (a) return a;
    } catch { /* next */ }
  }
  return undefined;
}

/** Check the Vault's signed tx pays exactly what we prepared. */
export function verifySignedTx(text: string, prep: PreparedVaultSend): { hex: string; txid: string } {
  const hex = text.trim().toLowerCase();
  if (!/^[0-9a-f]+$/.test(hex) || hex.length < 20)
    throw new Error("That QR code didn't contain a signed transaction.");
  let tx: Transaction;
  try {
    tx = Transaction.fromHex(hex);
  } catch {
    throw new Error("That QR code didn't contain a signed transaction.");
  }
  const outs = tx.outs.map((o) => ({ address: outAddress(o.script), value: Number(o.value) }));
  if (outs.length !== prep.outputs.length)
    throw new Error("Signed transaction has unexpected outputs. Nothing was broadcast.");
  for (const w of prep.outputs) {
    if (!outs.some((o) => o.address === w.address && o.value === w.value))
      throw new Error("The signed transaction doesn't match what you asked for. Nothing was broadcast.");
  }
  if (tx.ins.length !== prep.inputs)
    throw new Error("Signed transaction has unexpected inputs. Nothing was broadcast.");
  const wanted = new Set(prep.spends);
  const spent = new Set(
    tx.ins.map((i) => `${Array.from(i.hash).reverse().map((b) => b.toString(16).padStart(2, "0")).join("")}:${i.index}`),
  );
  if (spent.size !== wanted.size || [...spent].some((s) => !wanted.has(s)))
    throw new Error("The signed transaction spends different coins than the ones you reviewed. Nothing was broadcast.");
  return { hex, txid: tx.getId() };
}
