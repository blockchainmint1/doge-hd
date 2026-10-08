// Server-side relay for Dogecoin explorer lookups. The public block
// explorers (BlockCypher, SoChain) don't send CORS headers, so the browser
// can't call them directly — and Blockchair's free quota runs out mid-run.
// This route fetches them server-side, where CORS doesn't apply.
import { createFileRoute } from "@tanstack/react-router";

const TXID_RE = /^[0-9a-fA-F]{64}$/;
const ADDR_RE = /^[D9A][1-9A-HJ-NP-Za-km-z]{25,34}$/;
const HEX_RE = /^[0-9a-fA-F]+$/;

const BLOCKCHAIR = "https://api.blockchair.com/dogecoin";
const BLOCKCYPHER = "https://api.blockcypher.com/v1/doge/main";

async function rawTx(txid: string): Promise<string> {
  const attempts: Array<() => Promise<string>> = [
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

async function push(hex: string): Promise<unknown> {
  // Blockchair first, BlockCypher as fallback.
  const r1 = await fetch(`${BLOCKCHAIR}/push/transaction`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ data: hex }).toString(),
  });
  const j1 = await r1.json().catch(() => null);
  if (r1.ok && j1?.data?.transaction_hash) {
    return { txid: String(j1.data.transaction_hash) };
  }
  const msg1 = String(
    j1?.context?.error ?? j1?.data?.error ?? `Blockchair broadcast failed (${r1.status})`,
  );
  const r2 = await fetch(`${BLOCKCYPHER}/txs/push`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tx: hex }),
  });
  const j2 = await r2.json().catch(() => null);
  if (r2.ok && j2?.tx?.hash) return { txid: String(j2.tx.hash) };
  const msg2 = String(j2?.error ?? `BlockCypher broadcast failed (${r2.status})`);
  throw new Error(`${msg1} · ${msg2}`);
}

export const Route = createFileRoute("/api/public/doge/proxy")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: { action?: string; txid?: string; address?: string; hex?: string };
        try {
          body = await request.json();
        } catch {
          return Response.json({ error: "Invalid JSON body" }, { status: 400 });
        }
        try {
          switch (body.action) {
            case "rawTx": {
              const txid = String(body.txid ?? "");
              if (!TXID_RE.test(txid)) {
                return Response.json({ error: "Invalid txid" }, { status: 400 });
              }
              return Response.json({ hex: await rawTx(txid) });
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
                return Response.json({ error: "Invalid transaction hex" }, { status: 400 });
              }
              return Response.json(await push(hex));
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
