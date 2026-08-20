import { createFileRoute, Link } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "DOGE Ledger Reader — Read your Dogecoin from a Ledger" },
      {
        name: "description",
        content:
          "Read-only Dogecoin wallet. Plug in a Ledger, open the Dogecoin app, and see your DOGE balances across every account.",
      },
      { property: "og:title", content: "DOGE Ledger Reader — Read your Dogecoin from a Ledger" },
      {
        property: "og:description",
        content:
          "Read-only Dogecoin wallet. Plug in a Ledger, open the Dogecoin app, and see your DOGE balances across every account.",
      },
    ],
  }),
  component: Home,
});

function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-12 sm:px-6 sm:py-16">
        <h1 className="font-mono text-4xl font-bold tracking-tight md:text-6xl">
          Read your Dogecoin from a Ledger.
        </h1>
        <p className="mt-6 max-w-2xl text-muted-foreground">
          Plug in a Ledger, open the Dogecoin app, and view balances for every
          legacy (BIP44) account. Read-only. Your seed never leaves the device —
          this page never asks for it.
        </p>

        <div className="mt-12 grid gap-4 md:grid-cols-3">
          <Link to="/wallet">
            <Card className="h-full cursor-pointer border-primary/40 p-6 transition-colors hover:border-primary">
              <div className="font-mono text-xs uppercase tracking-widest text-primary">
                Hardware
              </div>
              <div className="mt-3 text-xl font-semibold">
                Connect Ledger & read balances
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                WebHID over USB. Open the Dogecoin app on the device, click
                Connect, then scan any number of receive addresses.
              </p>
            </Card>
          </Link>

          <Link to="/wallet" search={{ mode: "seed" } as any}>
            <Card className="h-full cursor-pointer border-primary/40 p-6 transition-colors hover:border-primary">
              <div className="font-mono text-xs uppercase tracking-widest text-primary">
                Seed
              </div>
              <div className="mt-3 text-xl font-semibold">
                Import a seed phrase
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                Type or paste a BIP39 mnemonic to derive Dogecoin addresses,
                read balances, sign sends locally, and reveal WIF keys. Stays
                in tab memory only — never saved.
              </p>
            </Card>
          </Link>

          <a
            href="https://blockchair.com/dogecoin"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Card className="h-full cursor-pointer p-6 transition-colors hover:border-primary">
              <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                Explorer
              </div>
              <div className="mt-3 text-xl font-semibold">
                blockchair.com/dogecoin
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                Address links open on Blockchair. Live balances on this site
                come from the public Blockchair API.
              </p>
            </Card>
          </a>
        </div>

        <div className="mt-16 rounded border border-border/70 bg-muted/20 p-5 text-sm">
          <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            Read-only
          </div>
          <p className="mt-2 text-muted-foreground">
            This tool does not sign, send, or store keys. To move funds, use
            Ledger Live or another Dogecoin wallet. To verify an address on
            device, use the Verify button next to any derived address.
          </p>
        </div>
      </main>
    </div>
  );
}
