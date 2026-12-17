// Pure helpers for building Dogecoin legacy (P2PKH) transactions.
// No signing here — the Ledger device does that.

import { base58 } from "@scure/base";
import { sha256 } from "@noble/hashes/sha2.js";

export const DUST_KOINU = 1_000_000; // 0.01 DOGE
export const DEFAULT_FEE_PER_KB = 50_000_000; // 0.5 DOGE / kB (koinu) — fallback if the node's estimate is unavailable
export const MAX_FEE_PER_KB = 1_000_000_000; // 10 DOGE / kB — refuse anything above this as a typo or a bad estimate

/** Parse the "DOGE per kB" field. Blank or invalid falls back to the default; an absurd rate is refused. */
export function parseFeePerKb(text: string): number {
  const n = Number(text);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_FEE_PER_KB;
  const rate = Math.round(n * 1e8);
  if (rate > MAX_FEE_PER_KB) {
    throw new Error(`Fee is too high — the most this wallet will pay is ${MAX_FEE_PER_KB / 1e8} DOGE per kB`);
  }
  return rate;
}

export type Utxo = {
  txid: string;
  vout: number;
  value: number; // koinu
  address: string;
  path: string; // full BIP32 path, e.g. m/44'/3'/0'/0/0
};

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToHex(b: Uint8Array): string {
  let s = "";
  for (const x of b) s += x.toString(16).padStart(2, "0");
  return s;
}

/** base58check decode with double-sha256 checksum. */
function b58cDecode(s: string): Uint8Array {
  const raw = base58.decode(s);
  if (raw.length < 5) throw new Error("Address too short");
  const payload = raw.slice(0, raw.length - 4);
  const checksum = raw.slice(raw.length - 4);
  const hash = sha256(sha256(payload));
  for (let i = 0; i < 4; i++) {
    if (hash[i] !== checksum[i]) throw new Error("Bad address checksum");
  }
  return payload;
}

/**
 * Build the locking script for a Dogecoin address.
 * P2PKH version byte = 0x1e ("D..."), P2SH version byte = 0x16 ("9..." / "A...").
 */
export function addressToScriptHex(address: string): string {
  const payload = b58cDecode(address.trim());
  const version = payload[0];
  const hash = payload.slice(1);
  if (hash.length !== 20) throw new Error("Unsupported address payload");
  if (version === 0x1e) {
    // OP_DUP OP_HASH160 <20> ... OP_EQUALVERIFY OP_CHECKSIG
    return `76a914${bytesToHex(hash)}88ac`;
  }
  if (version === 0x16) {
    // OP_HASH160 <20> ... OP_EQUAL
    return `a914${bytesToHex(hash)}87`;
  }
  throw new Error(`Not a Dogecoin address (version byte 0x${version.toString(16)})`);
}

export function isValidDogeAddress(address: string): boolean {
  try {
    addressToScriptHex(address);
    return true;
  } catch {
    return false;
  }
}

function varInt(n: number): string {
  if (n < 0xfd) return n.toString(16).padStart(2, "0");
  if (n <= 0xffff) {
    const b = new Uint8Array(2);
    new DataView(b.buffer).setUint16(0, n, true);
    return `fd${bytesToHex(b)}`;
  }
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, true);
  return `fe${bytesToHex(b)}`;
}

function amountLE(koinu: number): string {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, BigInt(Math.round(koinu)), true);
  return bytesToHex(b);
}

export type TxOutput = { scriptHex: string; value: number };

/** Serialize the output section exactly as Ledger's createPaymentTransaction expects. */
export function serializeOutputs(outputs: TxOutput[]): string {
  let hex = varInt(outputs.length);
  for (const o of outputs) {
    const script = o.scriptHex;
    hex += amountLE(o.value) + varInt(script.length / 2) + script;
  }
  return hex;
}

/** Rough legacy P2PKH transaction size in bytes. */
export function estimateSize(inputCount: number, outputCount: number, inputBytes = 148): number {
  return inputCount * inputBytes + outputCount * 34 + 10;
}

export function feeFor(inputCount: number, outputCount: number, feePerKb: number, inputBytes = 148): number {
  const size = estimateSize(inputCount, outputCount, inputBytes);
  return Math.max(1, Math.ceil((size / 1000) * feePerKb));
}

export type Selection = {
  inputs: Utxo[];
  amount: number;
  fee: number;
  change: number;
};

/**
 * Greedy largest-first coin selection. `amount` of -1 means "send everything".
 */
export function selectCoins(
  utxos: Utxo[],
  amount: number,
  feePerKb: number,
  sendMax: boolean,
  inputBytes = 148,
): Selection {
  const pool = [...utxos].sort((a, b) => b.value - a.value);

  if (sendMax) {
    const total = pool.reduce((s, u) => s + u.value, 0);
    const fee = feeFor(pool.length, 1, feePerKb, inputBytes);
    const send = total - fee;
    if (send < DUST_KOINU) throw new Error("Balance too small to cover the network fee");
    return { inputs: pool, amount: send, fee, change: 0 };
  }

  if (amount < DUST_KOINU) throw new Error("Amount is below the dust limit (0.01 DOGE)");

  const inputs: Utxo[] = [];
  let total = 0;
  for (const u of pool) {
    inputs.push(u);
    total += u.value;

    const feeWithChange = feeFor(inputs.length, 2, feePerKb, inputBytes);
    const feeNoChange = feeFor(inputs.length, 1, feePerKb, inputBytes);

    if (total >= amount + feeNoChange) {
      const change = total - amount - feeWithChange;
      if (change >= DUST_KOINU) {
        return { inputs, amount, fee: feeWithChange, change };
      }
      // Change would be dust — fold it into the fee.
      if (total >= amount + feeNoChange) {
        return { inputs, amount, fee: total - amount, change: 0 };
      }
    }
  }

  throw new Error("Insufficient funds for that amount plus the network fee");
}

export function dogeToKoinu(value: string): number {
  const s = value.trim();
  if (!/^\d*(\.\d{0,8})?$/.test(s) || s === "" || s === ".") {
    throw new Error("Enter a valid DOGE amount (up to 8 decimals)");
  }
  const [whole, frac = ""] = s.split(".");
  return Number(whole || "0") * 1e8 + Number(frac.padEnd(8, "0"));
}
