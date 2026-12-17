import { describe, expect, it } from "vitest";
import { base58 } from "@scure/base";
import { sha256 } from "@noble/hashes/sha2.js";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { payments, script, Transaction } from "bitcoinjs-lib";
import { DOGE_NETWORK } from "../vault/doge-vault";
import { importPrivateKey, signWithPrivateKey } from "./private-key";
import { privateKeyToWif, seedRootFromMnemonic, signWithSeed, wifForPath } from "./seed";
import { addressToScriptHex, feeFor, selectCoins } from "./tx";

// Public test fixture only: scalar 1, never use this key for funds.
const HEX = "0".repeat(63) + "1";
const PRIV = Uint8Array.from({ length: 32 }, (_, i) => i === 31 ? 1 : 0);
function checked(payload: Uint8Array) {
  return base58.encode(Uint8Array.from([...payload, ...sha256(sha256(payload)).slice(0, 4)]));
}
describe("single-address private-key import", () => {
  it.each([true, false])("imports WIF and hex with compression %s", (compressed) => {
    const key = importPrivateKey(privateKeyToWif(PRIV, compressed));
    const independentAddress = payments.p2pkh({ pubkey: secp256k1.getPublicKey(PRIV, compressed), network: DOGE_NETWORK }).address;
    expect(key.address).toBe(independentAddress);
    expect(key.compressed).toBe(compressed);
    expect(importPrivateKey(`  0x${HEX}  `, compressed).address).toBe(key.address);
  });
  it("rejects invalid checksums", () => {
    const raw = base58.decode(privateKeyToWif(PRIV));
    raw[raw.length - 1] ^= 1;
    expect(() => importPrivateKey(base58.encode(raw))).toThrow(/checksum/);
  });
  it("rejects another network", () => {
    expect(() => importPrivateKey(checked(Uint8Array.from([0x80, ...PRIV, 1])))).toThrow(/mainnet/);
  });
  it("rejects an invalid compression marker", () => {
    expect(() => importPrivateKey(checked(Uint8Array.from([0x9e, ...PRIV, 2])))).toThrow(/marker/);
  });
  it.each(["", "not a key", "0".repeat(64), "f".repeat(64)])("rejects invalid key %s", (value) => {
    expect(() => importPrivateKey(value)).toThrow();
  });
  it.each([true, false])("signs valid transactions with compression %s", (compressed) => {
    const key = importPrivateKey(HEX, compressed);
    const locking = addressToScriptHex(key.address);
    const inputs = [{ txid: "ab".repeat(32), vout: 0, value: 200_000_000, address: key.address, path: "Imported private key" }];
    const outputs = [{ scriptHex: locking, value: 190_000_000 }];
    const tx = Transaction.fromHex(signWithPrivateKey({ key, inputs, outputs }));
    const chunks = script.decompile(tx.ins[0].script)!;
    const signature = script.signature.decode(chunks[0] as Uint8Array);
    const hash = tx.hashForSignature(0, Uint8Array.from(locking.match(/../g)!, (s) => parseInt(s, 16)), signature.hashType);
    expect(secp256k1.verify(signature.signature, hash, key.publicKey, { prehash: false })).toBe(true);
    expect(chunks[1]).toEqual(key.publicKey);
    expect(tx.outs[0].value).toBe(190_000_000n);
  });
  it("rejects coins belonging to another address", () => {
    const key = importPrivateKey(HEX);
    expect(() => signWithPrivateKey({ key, inputs: [{ txid: "ab".repeat(32), vout: 0, value: 1, address: "other", path: "Imported private key" }], outputs: [] })).toThrow(/does not belong/);
  });
  it("matches the existing seed signer for the exported WIF", () => {
    const root = seedRootFromMnemonic("abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about");
    const { wif, address, path } = wifForPath(root, "m/44'/3'/0'/0/0");
    const inputs = [{ txid: "ab".repeat(32), vout: 0, value: 200_000_000, address, path }];
    const outputs = [{ scriptHex: addressToScriptHex(address), value: 190_000_000 }];
    expect(signWithPrivateKey({ key: importPrivateKey(wif), inputs, outputs })).toBe(signWithSeed({ root, inputs, outputs }));
  });
  it("accounts for larger uncompressed inputs in Send and Consolidate fees", () => {
    const key = importPrivateKey(HEX, false);
    const inputs = [{ txid: "ab".repeat(32), vout: 0, value: 200_000_000, address: key.address, path: "Imported private key" }];
    expect(feeFor(1, 1, 50_000_000, 180)).toBe(11_200_000);
    expect(selectCoins(inputs, 0, 50_000_000, true, 180).fee).toBe(11_200_000);
    expect(feeFor(1, 1, 50_000_000)).toBe(9_600_000);
  });
});
