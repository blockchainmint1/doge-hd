<div align="center">

# Ð · DOGE Wallet

**Your Dogecoin. Your keys. Your choice.**

A Dogecoin web wallet with Ledger support, offline HME Vault signing,<br />
recovery-phrase access, and single-address private-key import.

**Dogecoin mainnet** · **Ledger** · **HME Vault** · **Camera QR scanning**

[Open Wallet](https://doge.honest.money/wallet) · [Release Notes](https://doge.honest.money/change-log) · [Honest Money Ecosystem](https://honest.money)

</div>

---

## One wallet. Four ways to connect.

| Wallet mode | How it works | Where signing happens |
| :--- | :--- | :--- |
| **Ledger** | Connect by USB, open the Dogecoin app, and discover your addresses. | On your Ledger |
| **HME Vault** | Pair by QR, load public addresses, and exchange transaction QRs. | Offline in HME Vault |
| **Recovery phrase** | Derive addresses from a BIP39 phrase and optional passphrase. | Locally in your browser |
| **Private key** | Paste or camera-scan a Dogecoin WIF or hex key for one address. | Locally in your browser |

> [!IMPORTANT]
> Recovery-phrase and private-key modes expose secret material to the browser. Use a trusted device. For hardware or offline signing, choose Ledger or HME Vault instead.

## What you can do

- **Discover addresses** — view legacy Dogecoin addresses and their derivation paths, with receive/change scanning.
- **Check balances and history** — load network data through the app's NowNodes relay.
- **Receive DOGE** — choose an address and display its QR code.
- **Send DOGE** — review the recipient, amount, change, and fee before signing.
- **Consolidate coins** — combine small spendable outputs into fewer outputs using Ledger, a recovery phrase, or an imported private key.
- **Use recommended fees** — Send and Consolidate request the node's recommendation; you can still edit the fee.
- **Scan a private key** — use the camera to fill the masked import field, then explicitly click **Import private key**.

### HME Vault, without bringing your keys online

```text
Pair public keys → Load addresses → Review a send → Show unsigned QR
                                                         ↓
                  Broadcast ← Verify signed transaction ← Vault signs offline
```

The pairing shares public keys, not private keys. The wallet prepares an unsigned PSBT, and HME Vault returns the signed transaction by QR. Before broadcasting, the wallet checks the outputs and input count against the reviewed transaction.

- Supports **account 0**, using legacy P2PKH addresses.
- Lists the first **20 receive paths**, from `m/44'/3'/0'/0/0` through `m/44'/3'/0'/0/19`, plus used change addresses.
- For Vault consolidation, use **Send everything** to your own address. Each batch requires its own Vault signature.

## Get started

1. Open **[doge.honest.money/wallet](https://doge.honest.money/wallet)**.
2. Choose Ledger, HME Vault, recovery phrase, or private-key import.
3. Load your addresses and verify that they match your existing wallet.
4. Review the destination and fee carefully. Start with a small test transfer.

**Ledger:** use desktop Chrome, Edge, Brave, or Opera with WebHID over HTTPS. Install and open the Dogecoin app on the device before connecting.

**Camera scanning:** allow camera access when prompted. Scan a QR containing the private key itself in Dogecoin WIF or hex format—not a receiving address or recovery phrase. Decoding happens on the device.

## Key handling & spending notes

> [!CAUTION]
> Never put a private key or recovery phrase in an issue, pull request, chat, screenshot, or commit. Anyone with those secrets can spend the coins.

| Detail | Behavior |
| :--- | :--- |
| Imported private keys | Kept in tab memory, not saved or sent to a service; **Clear private key** or refresh removes them. |
| Vault pairing | Public pairing information is saved in browser storage for reconnection. Public keys can reveal address activity—treat them as sensitive. |
| Network requests | Address lookups, transaction data, and signed transaction broadcasts go through the server relay. |
| USD estimates | CoinMarketCap supplies the optional price; an unavailable price does not prevent sending. |
| Newly mined rewards | Require 240 confirmations before spending. Ordinary transfers do not inherit that mining-reward waiting period. |

This wallet supports **Dogecoin mainnet legacy addresses**. Litecoin belongs in its separate wallet project.

---

## For developers

### Stack

| Layer | Technology |
| :--- | :--- |
| App | React 19, TypeScript, TanStack Start & Router |
| Styling | Tailwind CSS 4, shadcn/ui, Lucide icons |
| Tooling | Vite, Bun, Vitest |
| Signing & keys | Ledger libraries, Scure/Noble, bitcoinjs-lib |
| QR exchange | qrcode, jsQR, animated Vault framing |
| Server | Cloudflare Workers deployment |

### Local development

With Bun installed, run these commands **from the repository folder**:

```sh
bun install
bun run dev
```

Open the local address printed by the development server.

The server relay needs `NOWNODES_API_KEY` for network access. `CMC_API_KEY` enables optional USD prices. Supply these as server-side environment secrets; never commit their values or expose them through `VITE_*` variables.

```sh
# Run the wallet's logic tests
bunx vitest run --maxWorkers=2

# Create a production build
bun run build
```

### Repository map

```text
src/
├── components/doge/           Wallet controls, sending, and consolidation
├── components/vault/          Pairing, camera scanning, and animated QRs
├── lib/doge/                  Address derivation, signing, fees, and network client
├── lib/vault/                 DOGE Vault PSBTs and QR framing
└── routes/
    ├── wallet.tsx             Wallet page
    ├── change-log.tsx         Release history
    └── api/public/doge/
        └── proxy.ts           Validated server-side NowNodes relay
```

Keep network credentials on the server and Node polyfills scoped to the browser. Vault QR framing is shared with the LTC Wallet implementation and must remain byte-compatible. See [AGENTS.md](AGENTS.md) for project rules.

You can also work in the **[Lovable editor](https://lovable.dev/projects/ec490c69-8baf-49b0-9364-7f88cbe623b2)**.

## License

Released under the [MIT License](LICENSE) — free to use, copy and change, with credit.

---

<div align="center">

**Part of the [Honest Money Ecosystem](https://honest.money)**

[Terms](https://doge.honest.money/terms) · [Privacy](https://doge.honest.money/privacy) · [Manifesto](https://doge.honest.money/manifesto)

</div>
