import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api")({
  head: () => ({
    meta: [
      { title: "API — DOGE Ledger Reader" },
      {
        name: "description",
        content:
          "There is no hosted API. DOGE Ledger Reader is a browser-only client that talks to a Ledger device over WebHID and to a public Trezor blockbook for balances.",
      },
      { property: "og:title", content: "API — DOGE Ledger Reader" },
      {
        property: "og:description",
        content: "Browser-only client. Ledger over WebHID, balances from Trezor blockbook.",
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
            There is no backend API.
          </div>
          <p>
            DOGE Ledger Reader is a fully client-side application. No server
            holds accounts, addresses, or keys. Your browser talks directly to
            two things:
          </p>
          <ul className="list-disc space-y-2 pl-6">
            <li>
              <span className="font-mono text-foreground">navigator.hid</span> —
              WebHID access to a Ledger device, to read the public key and
              address for a derivation path via the Dogecoin app.
            </li>
            <li>
              <a
                href="https://doge1.trezor.io/api/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-foreground underline-offset-4 hover:underline"
              >
                doge1.trezor.io
              </a>{" "}
              — the public Trezor blockbook REST API used for address balances
              and transaction counts.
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
              The Ledger Dogecoin app only signs legacy P2PKH — the same path
              Ledger Live uses.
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
