import { describe, expect, it } from "vitest";
import { seedRootFromMnemonic, deriveSeedAddresses } from "@/lib/doge/seed";
import { Transaction } from "bitcoinjs-lib";
import { addressToScriptHex } from "@/lib/doge/tx";
import { parsePairing, deriveVaultAddresses, verifySignedTx } from "./doge-vault";

const M = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

describe("HME Vault DOGE pairing", () => {
  it("watch-only addresses match the seed's m/44'/3'/0' addresses", () => {
    const root = seedRootFromMnemonic(M);
    const qr = JSON.stringify({ hmvault: 1, fp: "73c5da0a", doge: { "44": root.derive("m/44'/3'/0'").publicExtendedKey } });
    const p = parsePairing(qr);
    expect(deriveVaultAddresses(p, 0, 0, 3).map((a) => a.address)).toEqual(
      deriveSeedAddresses(root, 3, 0, 0, 0).map((a) => a.address),
    );
  });
  it("rejects a pairing code without a Dogecoin key", () => {
    expect(() => parsePairing('{"hmvault":1,"fp":"73c5da0a","ltc":{}}')).toThrow(/no Dogecoin key/);
  });
  it("refuses a signed transaction that spends different coins than the ones reviewed", () => {
    const address = "DFpN6QqFfUm3gKNaxN6tNcab1FArL9cZLE";
    const script = Uint8Array.from(Buffer.from(addressToScriptHex(address), "hex"));
    const reviewed = "ab".repeat(32);
    const build = (txid: string) => {
      const tx = new Transaction();
      tx.addInput(Uint8Array.from(Buffer.from(txid, "hex")).reverse(), 1);
      tx.addOutput(script, 150_000_000n);
      return tx.toHex();
    };
    const prep = { psbtBase64: "", outputs: [{ address, value: 150_000_000 }], inputs: 1, spends: [`${reviewed}:1`] };
    expect(verifySignedTx(build(reviewed), prep).hex).toBe(build(reviewed));
    expect(() => verifySignedTx(build("cd".repeat(32)), prep)).toThrow(/different coins/);
  });
});
