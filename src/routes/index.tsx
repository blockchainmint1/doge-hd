import { createFileRoute, Link } from "@tanstack/react-router";
import { Card } from "@/components/ui/card";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "DOGE Ledger Reader — Read your Dogecoin from a Ledger" },
      {
        name: "description",
        content:
          "Self-custody Dogecoin wallet. Check balances, send and consolidate DOGE with a Ledger, HME Vault, a recovery phrase, or a private key.",
      },
      { property: "og:title", content: "DOGE Ledger Reader — Read your Dogecoin from a Ledger" },
      {
        property: "og:description",
        content:
          "Self-custody Dogecoin wallet. Check balances, send and consolidate DOGE with a Ledger, HME Vault, a recovery phrase, or a private key.",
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
          legacy (BIP44) account, then send or consolidate with on-device
          confirmation. You can also pair an HME Vault, or import a recovery
          phrase or private key to sign in this tab.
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
                Address and transaction links open on Blockchair. Balances
                on this site come from our own relay to a Dogecoin full node.
              </p>
            </Card>
          </a>
        </div>

        <div className="mt-16 rounded border border-border/70 bg-muted/20 p-5 text-sm">
          <div className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            Where your keys are
          </div>
          <p className="mt-2 text-muted-foreground">
            With a Ledger or HME Vault, keys stay on that device and every
            send is confirmed there. An imported recovery phrase or private
            key is held in this tab's memory only — never saved, never sent
            to us — and signs locally. Import one only on a device you trust.
          </p>
        </div>
      </main>
    </div>
  );
}
