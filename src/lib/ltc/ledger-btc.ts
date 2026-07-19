import { installLedgerBufferPolyfill } from "@/lib/wallet/buffer-polyfill";

export type LtcAccountType = "bech32" | "p2sh" | "legacy";

export type LtcAddress = {
  path: string;
  address: string;
  publicKey: string;
};

const PURPOSE: Record<LtcAccountType, number> = {
  bech32: 84, // m/84'/2'/0' — native SegWit (ltc1...)
  p2sh: 49,   // m/49'/2'/0' — SegWit wrapped (M...)
  legacy: 44, // m/44'/2'/0' — legacy P2PKH (L...)
};

const FORMAT: Record<LtcAccountType, "bech32" | "p2sh" | "legacy"> = {
  bech32: "bech32",
  p2sh: "p2sh",
  legacy: "legacy",
};

let cachedTransport: { close: () => Promise<void> } | null = null;

async function connect() {
  await installLedgerBufferPolyfill();

  if (typeof navigator === "undefined" || !("hid" in navigator)) {
    throw new Error(
      "WebHID is not available in this browser. Use desktop Chrome, Edge, Brave, or Opera over HTTPS.",
    );
  }

  // Close any prior transport before opening a new one — WebHID throws
  // "The device is already open" if we try to open a device we still hold.
  if (cachedTransport) {
    try { await cachedTransport.close(); } catch { /* noop */ }
    cachedTransport = null;
  }

  // Belt-and-suspenders: WebHID can retain an opened HIDDevice reference
  // even after our transport says it closed (e.g. a prior page-level abort,
  // hot-reload, or an exception before finally ran). Force-close any device
  // the browser still lists as opened before we ask the transport for one.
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
  }) => {
    getWalletPublicKey: (
      path: string,
      opts: { verify?: boolean; format?: "legacy" | "p2sh" | "bech32" },
    ) => Promise<{ publicKey: string; bitcoinAddress: string; chainCode: string }>;
  };
  const btc = new AppBtc({ transport, currency: "litecoin" });
  return { transport, btc };
}

export async function getLtcAddresses(
  accountType: LtcAccountType,
  count: number,
  accountIndex = 0,
  chain: 0 | 1 = 0,
): Promise<LtcAddress[]> {
  const purpose = PURPOSE[accountType];
  const format = FORMAT[accountType];
  const { transport, btc } = await connect();
  try {
    const out: LtcAddress[] = [];
    for (let i = 0; i < count; i++) {
      const path = `${purpose}'/2'/${accountIndex}'/${chain}/${i}`;
      const r = await btc.getWalletPublicKey(path, { verify: false, format });
      out.push({ path: `m/${path}`, address: r.bitcoinAddress, publicKey: r.publicKey });
    }
    return out;
  } finally {
    try { await (transport as { close: () => Promise<void> }).close(); } catch { /* noop */ }
    cachedTransport = null;
  }
}

/**
 * Open one transport and derive many addresses. The callback is invoked as
 * each address is derived so callers can drive gap-limit discovery without
 * opening/closing the device per address.
 */
export async function deriveLtcAddresses(
  jobs: Array<{ accountType: LtcAccountType; accountIndex: number; chain: 0 | 1; index: number }>,
  onDerived: (job: { accountType: LtcAccountType; accountIndex: number; chain: 0 | 1; index: number }, addr: LtcAddress) => Promise<boolean | void> | boolean | void,
): Promise<void> {
  const { transport, btc } = await connect();
  try {
    for (const j of jobs) {
      const purpose = PURPOSE[j.accountType];
      const format = FORMAT[j.accountType];
      const path = `${purpose}'/2'/${j.accountIndex}'/${j.chain}/${j.index}`;
      const r = await btc.getWalletPublicKey(path, { verify: false, format });
      const addr: LtcAddress = {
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

export async function verifyLtcAddress(
  accountType: LtcAccountType,
  index: number,
  accountIndex = 0,
  chain: 0 | 1 = 0,
): Promise<string> {
  const purpose = PURPOSE[accountType];
  const format = FORMAT[accountType];
  const path = `${purpose}'/2'/${accountIndex}'/${chain}/${index}`;
  const { transport, btc } = await connect();
  try {
    const r = await btc.getWalletPublicKey(path, { verify: true, format });
    return r.bitcoinAddress;
  } finally {
    try { await (transport as { close: () => Promise<void> }).close(); } catch { /* noop */ }
    cachedTransport = null;
  }
}


export async function verifyLtcAddress(
  accountType: LtcAccountType,
  index: number,
  accountIndex = 0,
  chain: 0 | 1 = 0,
): Promise<string> {
  const purpose = PURPOSE[accountType];
  const format = FORMAT[accountType];
  const path = `${purpose}'/2'/${accountIndex}'/${chain}/${index}`;
  const { transport, btc } = await connect();
  try {
    const r = await btc.getWalletPublicKey(path, { verify: true, format });
    return r.bitcoinAddress;
  } finally {
    try { await (transport as { close: () => Promise<void> }).close(); } catch { /* noop */ }
    cachedTransport = null;
  }
}
