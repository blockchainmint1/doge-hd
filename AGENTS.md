# Project rules

- Keep the browser Node polyfills scoped to the client environment (`clientOnly()` in `vite.config.ts`), and never add a blanket `define: { "process.env": ... }`: both replace the server's real `process`, which blinds every route handler and server function to saved secrets.
- Read project secrets only inside a server-only boundary — a server route handler or a `createServerFn` `.handler()` body — never at module scope, so values can't reach the browser bundle.
- Route Dogecoin explorer traffic (raw transactions, unspent coins, broadcasts) through the server relay at `src/routes/api/public/doge/proxy.ts` first: browsers on this domain can't reach the CORS-blocked services, and Blockchair's free quota runs out mid-run; the relay answers from the NowNodes full node before falling back.
- Keep the relay's inputs strictly validated (txid, address and hex patterns with size caps) because `/api/public/*` bypasses site authentication.
- HME Vault (DOGE) support lives in `src/lib/vault/` + `src/components/vault/`; QR framing (`qr-parts.ts`) is copied unchanged from LTC Wallet so it stays byte-compatible with the Vault — never edit it locally.
- Set framing-protection headers in `src/server.ts` via `withSecurityHeaders` (`src/lib/preview-host.ts`), which skips preview and localhost hosts: the Lovable editor shows previews inside a frame, so a blanket `frame-ancestors` breaks the preview.
- Run `verifyCoins` (`src/lib/doge/verify-coins.ts`) on every input before any signing path: legacy Dogecoin signatures don't commit to input values, so relay-reported values must be proven against the parent transaction.
- Keep the relay's per-visitor limit in `src/lib/relay-limit.ts` (in-memory, best effort — the platform has no shared rate-limit store) and keep the client's wait-and-retry on 429 in `explorer.ts`, so long consolidations slow down instead of failing.
