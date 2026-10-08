// Server-side relay for Dogecoin explorer lookups. Two problems made the
// browser-only approach unreliable: Blockchair's free quota runs out mid-run
// (HTTP 402), and BlockCypher/SoChain don't send CORS headers so a browser on
// this domain can't call them at all. Fetching server-side fixes both, and
// NowNodes gives us a real Dogecoin full node as the first choice — its
// JSON-RPC answers getrawtransaction / sendrawtransaction with no per-day cap
// like Blockchair's free tier.
import { createFileRoute } from "@tanstack/react-router";

const TXID_RE = /^[0-9a-fA-F]{64}$/;
const ADDR_RE = /^[D9A][1-9A-HJ-NP-Za-km-z]{25,34}$/;
const HEX_RE = /^[0-9a-fA-F]+$/;

const BLOCKCHAIR = "https://api.blockchair.com/dogecoin";
const BLOCKCYPHER = "https://api.blockcypher.com/v1/doge/main";
const NOWNODES = "https://doge.nownodes.io/";

/** NowNodes JSON-RPC. The key is a secret, so it is read from the environment
 *  inside the handler — never bundled into client code. */
async function rpc<T>(
  key: string,
  method: string,
  params: unknown[] = [],
): Promise<T> {
  const r = await fetch(NOWNODES, {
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

async function rawTx(key: string, txid: string): Promise<string> {
  const attempts: Array<() => Promise<string>> = [
    // A full node has every confirmed transaction — no quota, no index lag.
    async () => {
      if (!key) throw new Error("NowNodes: no key");
      const hex = await rpc<string>(key, "getrawtransaction", [txid]);
      if (!hex || !HEX_RE.test(hex)) throw new Error("NowNodes: no hex");
      return hex;
    },
    async () => {
      const r = await fetch(`${BLOCKCHAIR}/raw/transaction/${txid}`);
      if (!r.ok) throw new Error(`Blockchair ${r.status}`);
      const j = await r.json();
      const hex: string | undefined =
        j?.data?.[txid]?.raw_transaction ??
        j?.data?.[txid]?.decoded_raw_transaction?.hex;
      if (!hex) throw new Error("Blockchair: no hex");
      return hex;
    },
    async () => {
      const r = await fetch(`${BLOCKCYPHER}/txs/${txid}?includeHex=true&limit=1`);
      if (!r.ok) throw new Error(`BlockCypher ${r.status}`);
      const j = await r.json();
      if (!j?.hex) throw new Error("BlockCypher: no hex");
      return String(j.hex);
    },
    async () => {
      const r = await fetch(`https://sochain.com/api/v2/get_tx/DOGE/${txid}`);
      if (!r.ok) throw new Error(`SoChain ${r.status}`);
      const j = await r.json();
      const hex: string | undefined = j?.data?.tx_hex;
      if (!hex) throw new Error("SoChain: no hex");
      return hex;
    },
  ];
  let lastErr: unknown;
  for (const fn of attempts) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

async function utxos(address: string) {
  const r = await fetch(
    `${BLOCKCYPHER}/addrs/${address}?unspentOnly=true&includeScript=false&limit=2000`,
  );
  if (!r.ok) throw new Error(`BlockCypher UTXO lookup failed (${r.status})`);
  return r.json();
}

async function push(key: string, hex: string): Promise<{ txid: string }> {
  const msgs: string[] = [];

  // 1. NowNodes — broadcast straight to a full node.
  if (key) {
    try {
      const txid = await rpc<string>(key, "sendrawtransaction", [hex]);
      if (txid && TXID_RE.test(txid)) return { txid };
      msgs.push(`NowNodes: ${txid || "no txid"}`);
    } catch (e) {
      msgs.push(e instanceof Error ? e.message : String(e));
    }
  }

  // 2. Blockchair.
  const r1 = await fetch(`${BLOCKCHAIR}/push/transaction`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ data: hex }).toString(),
  });
  const j1 = await r1.json().catch(() => null);
  if (r1.ok && j1?.data?.transaction_hash) {
    return { txid: String(j1.data.transaction_hash) };
  }
  msgs.push(
    String(
      j1?.context?.error ??
        j1?.data?.error ??
        `Blockchair broadcast failed (${r1.status})`,
    ),
  );

  // 3. BlockCypher.
  const r2 = await fetch(`${BLOCKCYPHER}/txs/push`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tx: hex }),
  });
  const j2 = await r2.json().catch(() => null);
  if (r2.ok && j2?.tx?.hash) return { txid: String(j2.tx.hash) };
  msgs.push(String(j2?.error ?? `BlockCypher broadcast failed (${r2.status})`));

  throw new Error(msgs.join(" · "));
}

export const Route = createFileRoute("/api/public/doge/proxy")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: {
          action?: string;
          txid?: string;
          vout?: number;
          address?: string;
          hex?: string;
        };
        try {
          body = await request.json();
        } catch {
          return Response.json({ error: "Invalid JSON body" }, { status: 400 });
        }
        // Secrets are server-only and must be read inside the handler.
        const key = process.env.NOWNODES_API_KEY ?? "";
        try {
          switch (body.action) {
            case "rawTx": {
              const txid = String(body.txid ?? "");
              if (!TXID_RE.test(txid)) {
                return Response.json({ error: "Invalid txid" }, { status: 400 });
              }
              return Response.json({ hex: await rawTx(key, txid) });
            }
            case "utxos": {
              const address = String(body.address ?? "");
              if (!ADDR_RE.test(address)) {
                return Response.json({ error: "Invalid address" }, { status: 400 });
              }
              return Response.json(await utxos(address));
            }
            case "push": {
              const hex = String(body.hex ?? "");
              if (!hex || !HEX_RE.test(hex) || hex.length > 200_000) {
                return Response.json(
                  { error: "Invalid transaction hex" },
                  { status: 400 },
                );
              }
              return Response.json(await push(key, hex));
            }
            // Chain tip height — used to work out how many confirmations a
            // payout has when the coin list came from Blockchair.
            case "height": {
              if (!key) {
                return Response.json({ error: "NowNodes: no key" }, { status: 502 });
              }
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
              if (!key) {
                return Response.json({ error: "NowNodes: no key" }, { status: 502 });
              }
              const results: Array<{ txid: string; vout: number; unspent: boolean; confirmations: number }> = [];
              for (let i = 0; i < ops.length; i += 50) {
                const chunk = ops.slice(i, i + 50);
                const r = await fetch(NOWNODES, {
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
                const arr = (await r.json()) as Array<{ id: number; result: { confirmations?: number } | null; error?: unknown }>;
                if (!Array.isArray(arr)) throw new Error("NowNodes: bad batch reply");
                for (const item of arr) {
                  const o = chunk[Number(item.id)];
                  if (!o) continue;
                  if (item.error) throw new Error("NowNodes: gettxout error");
                  results.push({
                    ...o,
                    unspent: item.result != null,
                    confirmations: Number(item.result?.confirmations ?? 0),
                  });
                }
              }
              return Response.json({ results });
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
