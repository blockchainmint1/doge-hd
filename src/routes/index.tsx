import { createFileRoute, Link } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "LTC Ledger Reader — Read your Litecoin from a Ledger" },
      {
        name: "description",
        content:
          "Read-only Litecoin wallet. Plug in a Ledger, open the Litecoin app, and see your balances across native SegWit, wrapped SegWit, and legacy accounts.",
      },
      { property: "og:title", content: "LTC Ledger Reader — Read your Litecoin from a Ledger" },
      {
        property: "og:description",
        content:
          "Read-only Litecoin wallet. Plug in a Ledger, open the Litecoin app, and see your balances across native SegWit, wrapped SegWit, and legacy accounts.",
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
          Read your Litecoin from a Ledger.
        </h1>
        <p className="mt-6 max-w-2xl text-muted-foreground">
          Plug in a Ledger, open the Litecoin app, and view balances for your
          native SegWit (BIP84), wrapped SegWit (BIP49), and legacy (BIP44)
          accounts. Read-only. Your seed never leaves the device — this page
          never asks for it.
        </p>

        <div className="mt-12 grid gap-4 md:grid-cols-2">
          <Link to="/wallet">
            <Card className="h-full cursor-pointer border-primary/40 p-6 transition-colors hover:border-primary">
              <div className="font-mono text-xs uppercase tracking-widest text-primary">
                Connect
              </div>
              <div className="mt-3 text-xl font-semibold">
                Connect Ledger & read balances
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                WebHID over USB. Open the Litecoin app on the device, click
                Connect, then scan any number of receive addresses.
              </p>
            </Card>
          </Link>

          <a
            href="https://litecoinspace.org"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Card className="h-full cursor-pointer p-6 transition-colors hover:border-primary">
              <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                Explorer
              </div>
              <div className="mt-3 text-xl font-semibold">
                litecoinspace.org
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                Balances and transaction counts on this site come from the
                public litecoinspace.org API.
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
            Ledger Live or another Litecoin wallet. To verify an address on
            device, use the Verify button next to any derived address.
          </p>
        </div>
      </main>
    </div>
  );
}
