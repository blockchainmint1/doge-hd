// Server-side relay for Dogecoin lookups. Every request goes to NowNodes —
// our own full node (JSON-RPC) plus its Blockbook address indexer — with no
// free-tier explorer in the path. Free services ran out of quota mid-run
// (Blockchair 402) or refused browser traffic (BlockCypher/SoChain CORS), so
// they are gone entirely. The key is a secret, read inside the handler only.
import { createFileRoute } from "@tanstack/react-router";
import { createRelayLimiter, visitorKey } from "@/lib/relay-limit";

// Rough per-visitor limit (see relay-limit.ts): in-memory, best effort.
const limiter = createRelayLimiter();

const TXID_RE = /^[0-9a-fA-F]{64}$/;
const ADDR_RE = /^[D9A][1-9A-HJ-NP-Za-km-z]{25,34}$/;
const HEX_RE = /^[0-9a-fA-F]+$/;

const RPC_URL = "https://doge.nownodes.io/";
const BLOCKBOOK = "https://dogebook.nownodes.io";

/** NowNodes JSON-RPC (full node). */
async function rpc<T>(
  key: string,
  method: string,
  params: unknown[] = [],
): Promise<T> {
  const r = await fetch(RPC_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-key": key,
    },
    body: JSON.stringify({ jsonrpc: "1.0", id: "wallet", method, params }),
  });
  if (!r.ok) throw new Error(`NowNodes ${r.status}`);
  const j = await r.json();
  if (j?.error) throw new Error(`NowNodes: ${j.error.message ?? "RPC error"}`);
  return j?.result as T;
}

/** NowNodes Blockbook indexer (address balances, UTXO lists, history). */
async function blockbook<T>(key: string, path: string): Promise<T> {
  const r = await fetch(`${BLOCKBOOK}/api/v2/${path}`, {
    headers: { "api-key": key },
  });
  if (!r.ok) {
    const detail = await r.text().catch(() => "");
    throw new Error(`NowNodes indexer ${r.status}: ${detail.slice(0, 200)}`);
  }
  return (await r.json()) as T;
}

function requireKey(key: string): string | null {
  return key ? null : "NowNodes key is not configured";
}

export const Route = createFileRoute("/api/public/doge/proxy")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const allowed = limiter.take(visitorKey(request), Date.now());
        if (!allowed.ok) {
          return Response.json(
            { error: "Too many requests — please wait a moment" },
            { status: 429, headers: { "Retry-After": String(allowed.retryAfterSec) } },
          );
        }
        let body: {
          action?: string;
          txid?: string;
          vout?: number;
          address?: string;
          hex?: string;
          limit?: number;
        };
        try {
          body = await request.json();
        } catch {
          return Response.json({ error: "Invalid JSON body" }, { status: 400 });
        }
        // Secrets are server-only and must be read inside the handler.
        const key = process.env.NOWNODES_API_KEY ?? "";
        const missing = requireKey(key);
        if (missing) {
          return Response.json({ error: missing }, { status: 502 });
        }
        try {
          switch (body.action) {
            // Full raw hex of one transaction (Ledger needs every parent tx).
            case "rawTx": {
              const txid = String(body.txid ?? "");
              if (!TXID_RE.test(txid)) {
                return Response.json({ error: "Invalid txid" }, { status: 400 });
              }
              const hex = await rpc<string>(key, "getrawtransaction", [txid]);
              if (!hex || !HEX_RE.test(hex)) {
                return Response.json({ error: "No hex returned" }, { status: 502 });
              }
              return Response.json({ hex });
            }
            // Unspent coins at one address, from the Blockbook indexer.
            case "utxos": {
              const address = String(body.address ?? "");
              if (!ADDR_RE.test(address)) {
                return Response.json({ error: "Invalid address" }, { status: 400 });
              }
              const rows = await blockbook<
                Array<{
                  txid: string;
                  vout: number;
                  value: string;
                  confirmations?: number;
                }>
              >(key, `utxo/${encodeURIComponent(address)}`);
              return Response.json({
                utxos: (Array.isArray(rows) ? rows : []).map((u) => ({
                  txid: String(u.txid),
                  vout: Number(u.vout),
                  value: Number(u.value),
                  confirmations: Number(u.confirmations ?? 0),
                })),
              });
            }
            // Balance + tx count for one address.
            case "addressStats": {
              const address = String(body.address ?? "");
              if (!ADDR_RE.test(address)) {
                return Response.json({ error: "Invalid address" }, { status: 400 });
              }
              const j = await blockbook<{
                balance?: string;
                unconfirmedBalance?: string;
                txs?: number;
              }>(key, `address/${encodeURIComponent(address)}?details=basic`);
              return Response.json({
                confirmed: Number(j?.balance ?? 0),
                unconfirmed: Number(j?.unconfirmedBalance ?? 0),
                txCount: Number(j?.txs ?? 0),
              });
            }
            // Recent transactions touching one address, with the signed
            // balance change for that address computed from vin/vout.
            case "addressTxs": {
              const address = String(body.address ?? "");
              if (!ADDR_RE.test(address)) {
                return Response.json({ error: "Invalid address" }, { status: 400 });
              }
              const limit = Math.min(Math.max(Math.floor(Number(body.limit ?? 15)) || 15, 1), 50);
              const j = await blockbook<{
                transactions?: Array<{
                  txid?: string;
                  blockTime?: number;
                  blockHeight?: number;
                  vin?: Array<{ addresses?: string[]; value?: string }>;
                  vout?: Array<{ addresses?: string[]; value?: string }>;
                }>;
              }>(
                key,
                `address/${encodeURIComponent(address)}?details=txs&pageSize=${limit}`,
              );
              const txs = (j?.transactions ?? [])
                .filter((t) => t?.txid)
                .map((t) => {
                  let change = 0;
                  for (const o of t.vout ?? []) {
                    if (o.addresses?.includes(address)) change += Number(o.value ?? 0);
                  }
                  for (const i of t.vin ?? []) {
                    if (i.addresses?.includes(address)) change -= Number(i.value ?? 0);
                  }
                  return {
                    hash: String(t.txid),
                    time:
                      typeof t.blockTime === "number"
                        ? new Date(t.blockTime * 1000).toISOString()
                        : null,
                    blockId: typeof t.blockHeight === "number" ? t.blockHeight : null,
                    balanceChange: change,
                  };
                });
              return Response.json({ txs });
            }
            // Broadcast a signed transaction straight to the full node.
            case "push": {
              const hex = String(body.hex ?? "");
              if (!hex || !HEX_RE.test(hex) || hex.length > 200_000) {
                return Response.json(
                  { error: "Invalid transaction hex" },
                  { status: 400 },
                );
              }
              const txid = await rpc<string>(key, "sendrawtransaction", [hex]);
              if (!txid || !TXID_RE.test(txid)) {
                return Response.json({ error: "No txid returned" }, { status: 502 });
              }
              return Response.json({ txid });
            }
            // Chain tip height.
            case "height": {
              const info = await rpc<{ blocks: number }>(
                key,
                "getblockchaininfo",
              );
              return Response.json({ height: Number(info?.blocks ?? 0) });
            }
            // Confirmations on one specific coin, straight from the node.
            case "confirmations": {
              const txid = String(body.txid ?? "");
              const vout = Number(body.vout ?? -1);
              if (!TXID_RE.test(txid) || !Number.isInteger(vout) || vout < 0 || vout > 5000) {
                return Response.json({ error: "Invalid outpoint" }, { status: 400 });
              }
              const out = await rpc<{ confirmations?: number } | null>(
                key,
                "gettxout",
                [txid, vout],
              );
              return Response.json({
                confirmations: Number(out?.confirmations ?? 0),
              });
            }
            // Which coins are still unspent right now (mempool included)?
            case "checkUnspent": {
              const list = (body as { outpoints?: unknown }).outpoints;
              if (!Array.isArray(list) || list.length === 0 || list.length > 500) {
                return Response.json({ error: "Invalid outpoints" }, { status: 400 });
              }
              const ops: Array<{ txid: string; vout: number }> = [];
              for (const o of list as Array<{ txid?: unknown; vout?: unknown }>) {
                const txid = String(o?.txid ?? "");
                const vout = Number(o?.vout ?? -1);
                if (!TXID_RE.test(txid) || !Number.isInteger(vout) || vout < 0 || vout > 5000) {
                  return Response.json({ error: "Invalid outpoint" }, { status: 400 });
                }
                ops.push({ txid, vout });
              }
              const results: Array<{ txid: string; vout: number; unspent: boolean; confirmations: number; coinbase: boolean }> = [];
              for (let i = 0; i < ops.length; i += 50) {
                const chunk = ops.slice(i, i + 50);
                const r = await fetch(RPC_URL, {
                  method: "POST",
                  headers: { "Content-Type": "application/json", "api-key": key },
                  body: JSON.stringify(
                    chunk.map((o, n) => ({
                      jsonrpc: "1.0",
                      id: n,
                      method: "gettxout",
                      params: [o.txid, o.vout, true],
                    })),
                  ),
                });
                if (!r.ok) throw new Error(`NowNodes ${r.status}`);
                const arr = (await r.json()) as Array<{ id: number; result: { confirmations?: number; coinbase?: boolean } | null; error?: unknown }>;
                if (!Array.isArray(arr)) throw new Error("NowNodes: bad batch reply");
                for (const item of arr) {
                  const o = chunk[Number(item.id)];
                  if (!o) continue;
                  if (item.error) throw new Error("NowNodes: gettxout error");
                  results.push({
                    ...o,
                    unspent: item.result != null,
                    confirmations: Number(item.result?.confirmations ?? 0),
                    coinbase: item.result?.coinbase === true,
                  });
                }
              }
              return Response.json({ results });
            }
            // Current DOGE price in USD, from CoinMarketCap.
            case "price": {
              const cmc = process.env.CMC_API_KEY ?? "";
              if (!cmc) {
                return Response.json({ price: null, note: "price unavailable" });
              }
              const r = await fetch(
                "https://pro-api.coinmarketcap.com/v2/cryptocurrency/quotes/latest?symbol=DOGE",
                { headers: { "X-CMC_PRO_API_KEY": cmc } },
              );
              if (!r.ok) return Response.json({ price: null, note: `CoinMarketCap ${r.status}` });
              const j = await r.json();
              const rows = j?.data?.DOGE;
              const row = Array.isArray(rows) ? rows[0] : rows;
              const price = Number(row?.quote?.USD?.price ?? 0);
              if (!Number.isFinite(price) || price <= 0) {
                return Response.json({ price: null, note: "price unavailable" });
              }
              return Response.json({ price });
            }
            // Recommended fee in DOGE per kB, from the node's own estimator.
            case "feeRate": {
              const res = await rpc<{ feerate?: number } | null>(
                key,
                "estimatesmartfee",
                [2],
              );
              const feerate = Number(res?.feerate ?? 0);
              if (!Number.isFinite(feerate) || feerate <= 0) {
                return Response.json(
                  { error: "No fee estimate available" },
                  { status: 502 },
                );
              }
              return Response.json({ feerate });
            }
            default:
              return Response.json({ error: "Unknown action" }, { status: 400 });
          }
        } catch (e) {
          return Response.json(
            { error: e instanceof Error ? e.message : String(e) },
            { status: 502 },
          );
        }
      },
    },
  },
});
