// Software (seed phrase) Dogecoin wallet: BIP39 → BIP32 → BIP44 legacy P2PKH,
// plus local transaction signing. Everything here runs in the browser only;
// the mnemonic never leaves the tab and is never persisted.

import { HDKey } from "@scure/bip32";
import { mnemonicToSeedSync, validateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { base58 } from "@scure/base";
import { sha256 } from "@noble/hashes/sha2.js";
import { ripemd160 } from "@noble/hashes/legacy.js";
import { secp256k1 } from "@noble/curves/secp256k1.js";

import { serializeOutputs, type TxOutput, type Utxo } from "./tx";

const PURPOSE = 44;
const COIN = 3;
const P2PKH_VERSION = 0x1e; // Dogecoin mainnet "D..."

export type SeedAddress = {
  path: string;
  address: string;
  publicKey: string;
};

function bytesToHex(b: Uint8Array): string {
  let s = "";
  for (const x of b) s += x.toString(16).padStart(2, "0");
  return s;
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function hash160(b: Uint8Array): Uint8Array {
  return ripemd160(sha256(b));
}

function b58check(payload: Uint8Array): string {
  const checksum = sha256(sha256(payload)).slice(0, 4);
  const full = new Uint8Array(payload.length + 4);
  full.set(payload);
  full.set(checksum, payload.length);
  return base58.encode(full);
}

export function pubkeyToAddress(pubkey: Uint8Array): string {
  const h = hash160(pubkey);
  const payload = new Uint8Array(21);
  payload[0] = P2PKH_VERSION;
  payload.set(h, 1);
  return b58check(payload);
}

export function normalizeMnemonic(phrase: string): string {
  return phrase.trim().toLowerCase().split(/\s+/).join(" ");
}

export function isValidMnemonic(phrase: string): boolean {
  try {
    return validateMnemonic(normalizeMnemonic(phrase), wordlist);
  } catch {
    return false;
  }
}

export function seedRootFromMnemonic(phrase: string, passphrase = ""): HDKey {
  const mnemonic = normalizeMnemonic(phrase);
  if (!validateMnemonic(mnemonic, wordlist)) {
    throw new Error("That is not a valid BIP39 seed phrase");
  }
  return HDKey.fromMasterSeed(mnemonicToSeedSync(mnemonic, passphrase));
}

export function derivePath(root: HDKey, path: string): HDKey {
  return root.derive(path.startsWith("m/") ? path : `m/${path}`);
}

export function pathFor(accountIndex: number, chain: 0 | 1, index: number): string {
  return `m/${PURPOSE}'/${COIN}'/${accountIndex}'/${chain}/${index}`;
}

/** Derive a run of sequential addresses from a seed phrase. */
export function deriveSeedAddresses(
  root: HDKey,
  count: number,
  accountIndex = 0,
  chain: 0 | 1 = 0,
  startIndex = 0,
): SeedAddress[] {
  const out: SeedAddress[] = [];
  for (let i = 0; i < count; i++) {
    const path = pathFor(accountIndex, chain, startIndex + i);
    const node = derivePath(root, path);
    if (!node.publicKey) throw new Error(`Derivation failed for ${path}`);
    out.push({ path, address: pubkeyToAddress(node.publicKey), publicKey: bytesToHex(node.publicKey) });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Local signing (legacy P2PKH, SIGHASH_ALL)
// ---------------------------------------------------------------------------

function u32le(n: number): string {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n >>> 0, true);
  return bytesToHex(b);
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

function reverseHex(hex: string): string {
  const b = hexToBytes(hex);
  return bytesToHex(b.reverse());
}

function pushData(hex: string): string {
  const len = hex.length / 2;
  if (len > 75) throw new Error("Unexpected script push size");
  return len.toString(16).padStart(2, "0") + hex;
}

function p2pkhScriptFromPubkey(pubkey: Uint8Array): string {
  return `76a914${bytesToHex(hash160(pubkey))}88ac`;
}

export type SeedSignInput = Utxo;

/**
 * Build and sign a complete legacy Dogecoin transaction with keys derived
 * from the seed. Returns raw signed hex ready to broadcast.
 */
export function signWithSeed(params: {
  root: HDKey;
  inputs: SeedSignInput[];
  outputs: TxOutput[];
  version?: number;
  lockTime?: number;
}): string {
  const { root, inputs, outputs } = params;
  const keys = inputs.map((u) => {
    const node = derivePath(root, u.path);
    if (!node.privateKey || !node.publicKey) {
      throw new Error(`No private key for ${u.path}`);
    }
    return { priv: node.privateKey, pub: node.publicKey };
  });
  return signWithKeys({ ...params, keys });
}

/** Shared legacy signer. Keys must match every input's address. */
export function signWithKeys(params: {
  inputs: Utxo[];
  outputs: TxOutput[];
  keys: { priv: Uint8Array; pub: Uint8Array }[];
  version?: number;
  lockTime?: number;
}): string {
  const { inputs, outputs, keys } = params;
  if (!inputs.length || keys.length !== inputs.length) throw new Error("Missing signing keys");
  const version = params.version ?? 1;
  const lockTime = params.lockTime ?? 0;
  const SEQ = "ffffffff";

  const outputSection = serializeOutputs(outputs);

  const scriptSigs: string[] = inputs.map((u, i) => {
    const prevScript = p2pkhScriptFromPubkey(keys[i].pub);
    // sanity: the derived key must actually own this UTXO
    if (pubkeyToAddress(keys[i].pub) !== u.address) {
      throw new Error(`Derived key for ${u.path} does not match ${u.address}`);
    }

    let preimage = u32le(version) + varInt(inputs.length);
    inputs.forEach((inp, j) => {
      preimage += reverseHex(inp.txid) + u32le(inp.vout);
      preimage += j === i ? varInt(prevScript.length / 2) + prevScript : "00";
      preimage += SEQ;
    });
    preimage += outputSection + u32le(lockTime) + u32le(1); // SIGHASH_ALL

    const hash = sha256(sha256(hexToBytes(preimage)));
    const der = secp256k1.sign(hash, keys[i].priv, {
      prehash: false,
      lowS: true,
      format: "der",
    });
    const sigHex = bytesToHex(der) + "01";
    return pushData(sigHex) + pushData(bytesToHex(keys[i].pub));
  });

  let tx = u32le(version) + varInt(inputs.length);
  inputs.forEach((u, i) => {
    tx +=
      reverseHex(u.txid) +
      u32le(u.vout) +
      varInt(scriptSigs[i].length / 2) +
      scriptSigs[i] +
      SEQ;
  });
  tx += outputSection + u32le(lockTime);
  return tx;
}

// ---------------------------------------------------------------------------
// WIF export
// ---------------------------------------------------------------------------

const WIF_VERSION = 0x9e; // Dogecoin mainnet private key prefix ("Q..."/"6...")

/** Encode a 32-byte private key as a Dogecoin WIF string. */
export function privateKeyToWif(priv: Uint8Array, compressed = true): string {
  const payload = new Uint8Array(1 + 32 + (compressed ? 1 : 0));
  payload[0] = WIF_VERSION;
  payload.set(priv, 1);
  if (compressed) payload[33] = 0x01;
  return b58check(payload);
}

/** Derive the WIF (and matching address) for a BIP44 path from the seed root. */
export function wifForPath(
  root: HDKey,
  path: string,
  compressed = true,
): { path: string; address: string; wif: string } {
  const node = derivePath(root, path);
  if (!node.privateKey || !node.publicKey) {
    throw new Error(`No private key available for ${path}`);
  }
  return {
    path,
    address: pubkeyToAddress(node.publicKey),
    wif: privateKeyToWif(node.privateKey, compressed),
  };
}
