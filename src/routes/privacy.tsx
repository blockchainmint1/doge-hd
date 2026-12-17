import { createFileRoute } from "@tanstack/react-router";


export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy — DOGE Ledger Reader" },
      { name: "description", content: "How DOGE Ledger Reader handles your data. Self-custody, no accounts, no ad trackers." },
      { property: "og:title", content: "Privacy — DOGE Ledger Reader" },
      { property: "og:description", content: "Self-custody, no accounts, no ad trackers." },
    ],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">

      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-16">
        <h1 className="font-mono text-3xl font-bold tracking-tight md:text-5xl">Privacy</h1>
        <p className="mt-3 font-mono text-xs uppercase tracking-widest text-muted-foreground">
          Last updated: December 17, 2026
        </p>

        <section className="mt-10 space-y-6 text-sm leading-relaxed text-muted-foreground">
          <p>
            DOGE Ledger Reader is a self-custody wallet. Keys and signing stay in your browser or on your hardware
            device. There is no account to sign up for and no advertising trackers on this site. Blockchain
            lookups and broadcasts go through a relay we run, described below.
          </p>

          <div>
            <h2 className="mb-2 font-mono text-base font-semibold uppercase tracking-widest text-foreground">
              What stays on your device
            </h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>A seed phrase or private key you import. It is held in this tab's memory only, is never written to storage, and is gone when you clear it, refresh, or close the tab.</li>
              <li>An HME Vault pairing (public keys only), saved in browser <span className="font-mono">localStorage</span> until you unpair.</li>
            </ul>
            <p className="mt-2">Seed phrases and private keys are never transmitted to us or anyone else.</p>
          </div>

          <div>
            <h2 className="mb-2 font-mono text-base font-semibold uppercase tracking-widest text-foreground">
              What leaves your browser
            </h2>
            <p>
              To show balances and history, find spendable coins, and broadcast
              transactions, your browser calls a relay on this site, which
              forwards the request to a Dogecoin full node and indexer run by
              NowNodes. The relay and its hosting provider can see your IP
              address, the addresses you look up, and the signed transactions
              you broadcast; NowNodes sees the addresses and transactions, but
              not your IP. The USD price comes from CoinMarketCap through the
              same relay. None of them can see your seed or any private key.
              Explorer links open blockchair.com in a new tab.
            </p>
          </div>

          <div>
            <h2 className="mb-2 font-mono text-base font-semibold uppercase tracking-widest text-foreground">
              Ledger hardware
            </h2>
            <p>
              When you connect a Ledger, communication happens over WebHID directly between your browser
              and the USB device. The seed never leaves the Ledger. Only public keys and addresses are read
              from it.
            </p>
          </div>

          <div>
            <h2 className="mb-2 font-mono text-base font-semibold uppercase tracking-widest text-foreground">
              Cookies & tracking
            </h2>
            <p>
              No advertising trackers and no third-party ad scripts. The hosting platform records basic visit
              activity on the published site — which pages are opened and what is clicked — so we can see how
              the site is used. It never includes your seed phrase or private keys.
            </p>
          </div>

          <div>
            <h2 className="mb-2 font-mono text-base font-semibold uppercase tracking-widest text-foreground">
              Data loss
            </h2>
            <p>
              This site keeps no copy of your seed phrase or private key. If you lose your own backup,
              your funds are unrecoverable and we cannot help.
            </p>
          </div>

          <div>
            <h2 className="mb-2 font-mono text-base font-semibold uppercase tracking-widest text-foreground">
              Contact
            </h2>
            <p>
              Questions? Reach the team via{" "}
              <a href="https://honest.money" target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:text-foreground hover:underline">honest.money</a>.
            </p>
          </div>
        </section>
      </main>


    </div>
  );
}
