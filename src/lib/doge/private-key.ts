// Browser-local single-address wallet. Never persist or transmit this object.
import { base58 } from "@scure/base";
import { sha256 } from "@noble/hashes/sha2.js";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { pubkeyToAddress, signWithKeys } from "./seed";
import type { TxOutput, Utxo } from "./tx";

export type ImportedPrivateKey = {
  privateKey: Uint8Array;
  publicKey: Uint8Array;
  address: string;
  compressed: boolean;
};

export function importPrivateKey(text: string, hexCompressed = true): ImportedPrivateKey {
  const value = text.trim();
  let privateKey: Uint8Array;
  let compressed = hexCompressed;
  if (/^(?:0x)?[0-9a-f]{64}$/i.test(value)) {
    const hex = value.replace(/^0x/i, "");
    privateKey = Uint8Array.from(hex.match(/../g)!, (s) => parseInt(s, 16));
  } else {
    let decoded: Uint8Array;
    try {
      if (value.length > 60) throw new Error();
      decoded = base58.decode(value);
    } catch {
      throw new Error("Enter a Dogecoin WIF private key or a 64-character hexadecimal key.");
    }
    if (decoded.length !== 37 && decoded.length !== 38) throw new Error("Invalid WIF length.");
    const payload = decoded.slice(0, -4);
    const checksum = sha256(sha256(payload)).slice(0, 4);
    if (!checksum.every((b, i) => b === decoded[decoded.length - 4 + i])) {
      throw new Error("Invalid WIF checksum — check the private key.");
    }
    if (payload[0] !== 0x9e) throw new Error("That WIF is not a Dogecoin mainnet private key.");
    compressed = payload.length === 34;
    if (compressed && payload[33] !== 1) throw new Error("Invalid WIF compression marker.");
    privateKey = payload.slice(1, 33);
  }
  if (!secp256k1.utils.isValidSecretKey(privateKey)) throw new Error("Invalid private key value.");
  const publicKey = secp256k1.getPublicKey(privateKey, compressed);
  return { privateKey, publicKey, address: pubkeyToAddress(publicKey), compressed };
}

export function signWithPrivateKey(params: {
  key: ImportedPrivateKey;
  inputs: Utxo[];
  outputs: TxOutput[];
}): string {
  if (params.inputs.some((u) => u.address !== params.key.address)) {
    throw new Error("This coin does not belong to the imported private key.");
  }
  return signWithKeys({
    inputs: params.inputs,
    outputs: params.outputs,
    keys: params.inputs.map(() => ({ priv: params.key.privateKey, pub: params.key.publicKey })),
  });
}