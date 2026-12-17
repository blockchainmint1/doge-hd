// Before signing, prove each coin against its parent transaction. The parent's
// hash must equal the coin's txid (which the signature commits to), so a relay
// that mis-reports a coin's value or owner can't trick the wallet into paying
// the difference away as an oversized fee.
import { Transaction } from "bitcoinjs-lib";

import { getRawTx } from "./explorer";
import { addressToScriptHex } from "./tx";

export type CoinToCheck = { txid: string; vout: number; value: number; address: string };

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Throws unless `parentHex` really is the coin's parent and pays the stated value to the stated address. */
export function checkCoin(coin: CoinToCheck, parentHex: string): void {
  const label = `${coin.txid.slice(0, 12)}…:${coin.vout}`;
  let tx: Transaction;
  try {
    tx = Transaction.fromHex(parentHex);
  } catch {
    throw new Error(`Couldn't read the parent transaction of coin ${label}. Nothing was signed.`);
  }
  if (tx.getId() !== coin.txid.toLowerCase()) {
    throw new Error(`The parent transaction of coin ${label} doesn't match its ID. Nothing was signed.`);
  }
  const out = tx.outs[coin.vout];
  if (!out) throw new Error(`Coin ${label} doesn't exist in its parent transaction. Nothing was signed.`);
  if (BigInt(out.value) !== BigInt(coin.value)) {
    throw new Error(`Coin ${label} was reported with the wrong value. Nothing was signed.`);
  }
  if (toHex(out.script) !== addressToScriptHex(coin.address)) {
    throw new Error(`Coin ${label} doesn't belong to ${coin.address}. Nothing was signed.`);
  }
}

/** Check every coin, a few parents at a time. */
export async function verifyCoins(
  coins: CoinToCheck[],
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  let next = 0;
  let done = 0;
  async function worker() {
    while (next < coins.length) {
      const coin = coins[next++];
      if (!coin) return;
      checkCoin(coin, await getRawTx(coin.txid));
      onProgress?.(++done, coins.length);
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, coins.length) }, worker));
}
