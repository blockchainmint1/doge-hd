import { describe, expect, it } from "vitest";
import { seedRootFromMnemonic, deriveSeedAddresses } from "@/lib/doge/seed";
import { parsePairing, deriveVaultAddresses } from "./doge-vault";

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
});
