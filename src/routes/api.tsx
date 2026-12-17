import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api")({
  head: () => ({
    meta: [
      { title: "API — DOGE Ledger Reader" },
      {
        name: "description",
        content:
          "How DOGE Ledger Reader is built: keys and signing in the browser or on your device, chain data through a relay to a Dogecoin full node.",
      },
      { property: "og:title", content: "API — DOGE Ledger Reader" },
      {
        property: "og:description",
        content: "Keys and signing stay local. Chain data comes through a relay to a Dogecoin full node.",
      },
    ],
  }),
  component: ApiPage,
});

function ApiPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6 sm:py-16">
        <h1 className="font-mono text-3xl font-bold tracking-tight md:text-5xl">API</h1>
        <p className="mt-3 font-mono text-xs uppercase tracking-widest text-muted-foreground">
          Architecture
        </p>

        <section className="mt-10 space-y-6 text-sm leading-relaxed text-muted-foreground">
          <div className="rounded border border-border bg-muted/30 p-4 font-mono text-foreground">
            Keys and signing stay local. Chain data goes through one relay.
          </div>
          <p>
            No server holds accounts or keys. Signing happens in your browser
            or on your hardware device. Your browser talks to two things:
          </p>
          <ul className="list-disc space-y-2 pl-6">
            <li>
              <span className="font-mono text-foreground">navigator.hid</span> —
              WebHID access to a Ledger device, to read addresses and sign
              transactions with the Dogecoin app.
            </li>
            <li>
              <span className="font-mono text-foreground">/api/public/doge/proxy</span> —
              a relay on this site that forwards balance, history, unspent-coin,
              fee and broadcast requests to a Dogecoin full node and Blockbook
              indexer at NowNodes, and price requests to CoinMarketCap. It is
              not a general-purpose API and may be rate limited.
            </li>
          </ul>
          <div>
            <h2 className="mb-2 font-mono text-base font-semibold uppercase tracking-widest text-foreground">
              Derivation paths
            </h2>
            <ul className="space-y-1 font-mono text-xs">
              <li>Legacy P2PKH: m/44'/3'/{`{account}`}'/0/{`{index}`}</li>
            </ul>
            <p className="mt-2">
              Dogecoin's SLIP-0044 coin type is <span className="font-mono text-foreground">3</span>.
              The same path is used for Ledger, HME Vault and imported
              recovery phrases — the one Ledger Live uses.
            </p>
          </div>

          <p>
            Part of the{" "}
            <a
              href="https://honest.money"
              target="_blank"
              rel="noopener noreferrer"
              className="underline-offset-4 hover:text-foreground hover:underline"
            >
              honest.money
            </a>{" "}
            ecosystem. Learn to build on TEXITcoin and the Omni layer 2 at{" "}
            <a
              href="https://texitcoin.org/build"
              target="_blank"
              rel="noopener noreferrer"
              className="underline-offset-4 hover:text-foreground hover:underline"
            >
              texitcoin.org/build
            </a>
            .
          </p>
        </section>
      </main>
    </div>
  );
}
