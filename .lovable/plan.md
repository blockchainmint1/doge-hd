# Pivot: EVM wallet → Litecoin (Ledger) wallet

Big change. We rip out every EVM chain, token, swap, disperse/multi-send, and RPC path, and rebuild the app around **read-only Litecoin balances from a Ledger device**.

## Scope

**In**
- Connect to Ledger via WebUSB/WebHID using `@ledgerhq/hw-app-btc` (the Bitcoin app also serves Litecoin).
- User opens the **Litecoin** app on the Ledger.
- App derives the extended public key (xpub) for the standard LTC paths:
  - `m/84'/2'/0'` — native SegWit (bech32 `ltc1…`) — default
  - `m/49'/2'/0'` — wrapped SegWit (`M…`)
  - `m/44'/2'/0'` — legacy (`L…`)
- Scan receive + change chains, gap-limit 20, show:
  - Per-address balance and tx count
  - Wallet total (LTC + USD estimate via a public price feed)
  - "Verify on device" button per address (calls `getWalletPublicKey` with `verify: true` so the address shows on the Ledger screen)
- Chain data comes from a public block explorer API (Blockstream-style / Blockchair / mempool.space LTC) — read-only, no RPC/private keys.
- Existing wallet primitives kept: Ledger connect flow, dark theme, honest.money footer, manifesto/privacy/terms/changelog, mobile layout, QR receive.

**Out (deleted)**
- All EVM chains (Ethereum, Base, BSC, Zero Chill) and their tokens.
- LI.FI swap tab + `swap.functions.ts` + `swap-panel.tsx` + `LIFI_*` secrets usage.
- Disperse / multi-send tab.
- Send / Sweep tabs (this becomes read-only for now).
- Mnemonic + private-key import flows (Ledger-only, read-only).
- EVM RPC fee/nonce/tx build code (`rpc.ts`, `fees.ts`, `disperse.ts`, `ledger.ts` EVM helpers, `zerochill-rpc.ts` public route).

## File-level changes

### Delete
- `src/lib/wallet/rpc.ts`, `fees.ts`, `disperse.ts`, `chains.ts`, `scan.ts`, `scan.functions.ts`, `hd.ts`, `crypto.ts`, `secret.ts`, `storage.ts`, `mnemonic.ts` (if present), `buffer-polyfill.ts` (keep — Ledger still needs it), `swap.functions.ts`
- `src/components/wallet/swap-panel.tsx`
- `src/routes/api/public/zerochill-rpc.ts`
- `src/routes/onboarding.create.tsx`, `onboarding.import.tsx`
- `src/routes/balances.tsx` (replaced)
- EVM sections of `src/routes/wallet.tsx` (replaced)

### Replace `src/lib/wallet/ledger.ts` with `src/lib/ltc/ledger-btc.ts`
- Reuse existing WebHID transport bootstrap + Buffer polyfill.
- Use `@ledgerhq/hw-app-btc` with `currency: "litecoin"` (sets the right P2PKH/P2SH version bytes and bech32 hrp `ltc`).
- Exports: `connectLedgerBtc()`, `getXpub(path, purpose)`, `deriveAddresses(xpub, purpose, chain, start, count)`, `verifyAddressOnDevice(path)`.
- Address derivation from xpub done in browser with `bip32` + `@scure/btc-signer` (or `bitcoinjs-lib`) configured for Litecoin network params. **No** private keys ever touched.

### New `src/lib/ltc/explorer.ts`
- Wrapper for a public LTC explorer HTTP API. Default: mempool.space's Litecoin instance (`https://litecoinspace.org/api/`) which mirrors the mempool.space schema.
- Endpoints used:
  - `GET /address/:addr` → funded/spent sums + tx count
  - `GET /address/:addr/txs` (optional, for future tx list)
- Batched with small concurrency (5) to be nice to the free endpoint.
- USD price via `https://api.coingecko.com/api/v3/simple/price?ids=litecoin&vs_currencies=usd` (cached client-side for 60s). If Coingecko is blocked we fall through to a "—" USD column.

### Rewrite `src/routes/index.tsx`
Landing pitch: "Read-only Litecoin wallet backed by your Ledger. Verify addresses on device, never enter a seed." Single primary CTA → **Connect Ledger**.

### Rewrite `src/routes/wallet.tsx` (or rename to `src/routes/ltc.tsx`)
- No more chain switcher, no tabs cluttered with send/swap.
- Tabs: **Accounts** · **Receive** · **Verify** · **xpub**.
- **Accounts**: purpose selector (Native SegWit / Wrapped / Legacy), account index (`0`, `1`, `2`…), scan button, results grid = derived addresses with balance + tx count + open-in-explorer link + on-device verify button. Total at top.
- **Receive**: shows the next unused receive address + QR + on-device verify button.
- **Verify**: paste any derivation path or address, request the device to redisplay it for confirmation.
- **xpub**: reveal-on-click, copy button, warning about privacy implications.

### Keep
- `src/lib/wallet/buffer-polyfill.ts` (Ledger runtime needs it)
- Global header/footer, manifesto/privacy/terms/change-log/api routes (edit copy to say Litecoin, not EVM)
- QR component
- Version bump + changelog entry ("v2.0.0 — Pivoted to Litecoin read-only wallet with Ledger")

### Config
- `vite.config.ts` polyfills stay (Ledger transports still need Buffer/events).
- Remove `LIFI_*` env reads; delete `swap.functions.ts` deletes them anyway.

## Verification

1. Load `/wallet`, click **Connect Ledger**, open the **Litecoin** app on device → xpub is read for `m/84'/2'/0'`.
2. Scanning derives addresses starting `ltc1q…`; balances match `litecoinspace.org` for the known test address.
3. Clicking **Verify on device** shows the same address on the Ledger screen.
4. Zero references to Ethereum / EVM / swap / disperse remain in the codebase (`rg -i "eth|evm|swap|disperse" src/` returns only unrelated words).
5. Mobile view: no horizontal scroll; tabs wrap.

## Open questions (please confirm before I start)

1. **Address types** — default to **native SegWit (`ltc1…`) only** with the other purposes as a dropdown, or scan all three purposes in parallel?
2. **Explorer** — OK to use `litecoinspace.org` (free, no API key)? Alternative is Blockchair which is faster but has a stricter free tier.
3. **Read-only forever, or is send coming later?** If send is on the roadmap, I'll structure `ledger-btc.ts` with PSBT signing hooks in place (a bit more upfront but no rewrite later). If not, I keep it lean.
4. **Onboarding** — since there's no seed/import anymore, do you want the landing page to also work as the "connect" step (single page), or keep a dedicated `/connect` route?
