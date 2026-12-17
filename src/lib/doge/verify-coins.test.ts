import { describe, expect, it } from "vitest";
import { Transaction } from "bitcoinjs-lib";
import { checkCoin } from "./verify-coins";
import { addressToScriptHex } from "./tx";

const ADDRESS = "DFpN6QqFfUm3gKNaxN6tNcab1FArL9cZLE";
const OTHER = "D5ERdEN1gsouFSs7zsq7VYJxyWP6dP28H1";

function parent(value: number) {
  const tx = new Transaction();
  tx.addInput(new Uint8Array(32).fill(7), 0);
  tx.addOutput(Uint8Array.from(Buffer.from(addressToScriptHex(ADDRESS), "hex")), BigInt(value));
  return { hex: tx.toHex(), txid: tx.getId() };
}

describe("coins are proven against their parent transaction before signing", () => {
  const p = parent(200_000_000);
  const coin = { txid: p.txid, vout: 0, value: 200_000_000, address: ADDRESS };

  it("accepts a coin that matches its parent", () => {
    expect(() => checkCoin(coin, p.hex)).not.toThrow();
  });
  it("refuses an under-reported value", () => {
    expect(() => checkCoin({ ...coin, value: 100_000_000 }, p.hex)).toThrow(/wrong value/);
  });
  it("refuses a parent that doesn't hash to the coin's ID", () => {
    expect(() => checkCoin(coin, parent(100_000_000).hex)).toThrow(/doesn't match its ID/);
  });
  it("refuses a coin that belongs to another address", () => {
    expect(() => checkCoin({ ...coin, address: OTHER }, p.hex)).toThrow(/doesn't belong/);
  });
  it("refuses an output that doesn't exist", () => {
    expect(() => checkCoin({ ...coin, vout: 3 }, p.hex)).toThrow(/doesn't exist/);
  });
});
