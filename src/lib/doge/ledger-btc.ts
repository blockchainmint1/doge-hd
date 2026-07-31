import { installLedgerBufferPolyfill } from "@/lib/wallet/buffer-polyfill";

export type DogeAddress = {
  path: string;
  address: string;
  publicKey: string;
};

// Dogecoin only uses BIP44 legacy P2PKH (addresses start with 'D').
// SLIP-0044 coin type for Dogecoin is 3.
const PURPOSE = 44;
const COIN = 3;

let cachedTransport: { close: () => Promise<void> } | null = null;

async function connect() {
  await installLedgerBufferPolyfill();

  if (typeof navigator === "undefined" || !("hid" in navigator)) {
    throw new Error(
      "WebHID is not available in this browser. Use desktop Chrome, Edge, Brave, or Opera over HTTPS.",
    );
  }

  if (cachedTransport) {
    try { await cachedTransport.close(); } catch { /* noop */ }
    cachedTransport = null;
  }

  try {
    const hid = (navigator as unknown as { hid: { getDevices: () => Promise<Array<{ opened: boolean; close: () => Promise<void> }>> } }).hid;
    const devices = await hid.getDevices();
    for (const d of devices) {
      if (d.opened) {
        try { await d.close(); } catch { /* noop */ }
      }
    }
  } catch { /* noop */ }

  const { default: TransportWebHID } = await import("@ledgerhq/hw-transport-webhid");
  const transport = await TransportWebHID.create();
  cachedTransport = transport as unknown as { close: () => Promise<void> };

  const AppBtcMod = await import("@ledgerhq/hw-app-btc");
  const AppBtc = (AppBtcMod.default ?? (AppBtcMod as unknown as { AppBtc: unknown }).AppBtc) as new (opts: {
    transport: unknown;
    currency: string;
  }) => LedgerBtcApp;
  const btc = new AppBtc({ transport, currency: "dogecoin" });
  return { transport, btc };
}

type SplitTx = unknown;

type LedgerBtcApp = {
  getWalletPublicKey: (
    path: string,
    opts: { verify?: boolean; format?: "legacy" | "p2sh" | "bech32" },
  ) => Promise<{ publicKey: string; bitcoinAddress: string; chainCode: string }>;
  splitTransaction: (
    txHex: string,
    isSegwitSupported?: boolean,
    hasTimestamp?: boolean,
    hasExtraData?: boolean,
  ) => SplitTx;
  createPaymentTransaction: (arg: {
    inputs: Array<[SplitTx, number, string | null, number | null]>;
    associatedKeysets: string[];
    changePath?: string;
    outputScriptHex: string;
    lockTime?: number;
    sigHashType?: number;
    segwit?: boolean;
    additionals?: string[];
  }) => Promise<string>;
};

export type SignInput = {
  /** Full raw hex of the transaction that created this UTXO. */
  rawTxHex: string;
  vout: number;
  /** BIP32 path without the leading "m/", e.g. 44'/3'/0'/0/2 */
  path: string;
};

/**
 * Ask the Ledger to sign a legacy Dogecoin transaction.
 * Returns the signed raw transaction hex, ready to broadcast.
 */
export async function signDogeTransaction(params: {
  inputs: SignInput[];
  /** Pre-serialized output section (see lib/doge/tx.ts serializeOutputs). */
  outputScriptHex: string;
  /** Path of the change output, without "m/". Omit when there is no change. */
  changePath?: string;
}): Promise<string> {
  const { transport, btc } = await connect();
  try {
    const inputs = params.inputs.map(
      (i) => [btc.splitTransaction(i.rawTxHex, false), i.vout, null, null] as [SplitTx, number, string | null, number | null],
    );
    return await btc.createPaymentTransaction({
      inputs,
      associatedKeysets: params.inputs.map((i) => i.path),
      changePath: params.changePath,
      outputScriptHex: params.outputScriptHex,
      sigHashType: 1,
      segwit: false,
      additionals: [],
    });
  } finally {
    try { await (transport as { close: () => Promise<void> }).close(); } catch { /* noop */ }
    cachedTransport = null;
  }
}


export async function getDogeAddresses(
  count: number,
  accountIndex = 0,
  chain: 0 | 1 = 0,
): Promise<DogeAddress[]> {
  const { transport, btc } = await connect();
  try {
    const out: DogeAddress[] = [];
    for (let i = 0; i < count; i++) {
      const path = `${PURPOSE}'/${COIN}'/${accountIndex}'/${chain}/${i}`;
      const r = await btc.getWalletPublicKey(path, { verify: false, format: "legacy" });
      out.push({ path: `m/${path}`, address: r.bitcoinAddress, publicKey: r.publicKey });
    }
    return out;
  } finally {
    try { await (transport as { close: () => Promise<void> }).close(); } catch { /* noop */ }
    cachedTransport = null;
  }
}

/**
 * Open one transport and derive many addresses. The callback fires as each
 * address is derived so callers can drive gap-limit discovery without
 * opening/closing the device per address.
 */
export async function deriveDogeAddresses(
  jobs: Array<{ accountIndex: number; chain: 0 | 1; index: number }>,
  onDerived: (job: { accountIndex: number; chain: 0 | 1; index: number }, addr: DogeAddress) => Promise<boolean | void> | boolean | void,
): Promise<void> {
  const { transport, btc } = await connect();
  try {
    for (const j of jobs) {
      const path = `${PURPOSE}'/${COIN}'/${j.accountIndex}'/${j.chain}/${j.index}`;
      const r = await btc.getWalletPublicKey(path, { verify: false, format: "legacy" });
      const addr: DogeAddress = {
        path: `m/${path}`,
        address: r.bitcoinAddress,
        publicKey: r.publicKey,
      };
      const cont = await onDerived(j, addr);
      if (cont === false) break;
    }
  } finally {
    try { await (transport as { close: () => Promise<void> }).close(); } catch { /* noop */ }
    cachedTransport = null;
  }
}

export async function verifyDogeAddress(
  index: number,
  accountIndex = 0,
  chain: 0 | 1 = 0,
): Promise<string> {
  const path = `${PURPOSE}'/${COIN}'/${accountIndex}'/${chain}/${index}`;
  const { transport, btc } = await connect();
  try {
    const r = await btc.getWalletPublicKey(path, { verify: true, format: "legacy" });
    return r.bitcoinAddress;
  } finally {
    try { await (transport as { close: () => Promise<void> }).close(); } catch { /* noop */ }
    cachedTransport = null;
  }
}
