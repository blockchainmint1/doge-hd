import { createFileRoute } from "@tanstack/react-router";
import { Card, CardContent } from "@/components/ui/card";
import { CURRENT_VERSION } from "@/lib/version";

type ChangelogEntry = {
  version: string;
  date: string;
  changes: string[];
};

const ENTRIES: ChangelogEntry[] = [
  {
    version: "v3.9.3",
    date: "2026-12-17",
    changes: [
      "Private-key import: the key goes back to hidden whenever the box is emptied, so the next key you paste never appears in plain text",
    ],
  },
  {
    version: "v3.9.2",
    date: "2026-12-17",
    changes: [
      "Private-key import: Show / Hide lets you check a scanned or pasted key before importing; every new scan starts hidden",
    ],
  },
  {
    version: "v3.9.1",
    date: "2026-12-17",
    changes: [
      "Updated build and support packages within their current versions, clearing 39 of 79 security advisories including all 3 rated critical",
    ],
  },
  {
    version: "v3.9.0",
    date: "2026-12-17",
    changes: [
      "The network relay now limits how fast one visitor can call it, protecting the paid node key from casual abuse; if the wallet hits the limit it waits and carries on by itself",
      "The code is now published under the MIT licence",
    ],
  },
  {
    version: "v3.8.0",
    date: "2026-12-17",
    changes: [
      "Every coin is now proven against its parent transaction before signing, so a wrong value from the network can never be paid away as an oversized fee",
      "Deep scans (Ledger, recovery phrase and Vault) now stop with a clear message if a balance lookup fails, instead of treating that address as empty",
      "HME Vault: the signed transaction is checked to spend exactly the coins you reviewed before it is broadcast",
      "The published site can no longer be embedded inside another website",
      "Privacy page now states that the hosting platform records basic visit activity",
      "Updated packages with known security advisories",
    ],
  },
  {
    version: "v3.7.0",
    date: "2026-12-17",
    changes: [
      "Send: editing the recipient, amount, fee or sources after Review now discards the draft, and the review shows the address that will actually be paid",
      "Send and Consolidate refuse a fee above 10 DOGE per kB, so a typo or a bad estimate can't burn coins",
      "Ledger: Verify on device now checks each address's own path, fixing false mismatches after a deep scan",
      "Privacy, API and home pages rewritten to describe the wallet as it works today",
      "Sitemap and robots file now point at doge.honest.money",
    ],
  },
  {
    version: "v3.6.2",
    date: "2026-12-17",
    changes: ["Refreshed the repository README with a wallet overview, connection-mode comparison, safety notes, Vault workflow, and developer setup instructions"],
  },
  {
    version: "v3.6.1",
    date: "2026-12-17",
    changes: ["Scan a Dogecoin private-key QR with your camera to fill the masked import field; invalid QRs are rejected and scanning stays on your device"],
  },
  {
    version: "v3.6.0",
    date: "2026-12-17",
    changes: [
      "Import a Dogecoin mainnet private key (WIF or hex) for one address, view its balance, and sign Send or Consolidate locally",
      "Private keys stay in tab memory only; clear or refresh to remove them. WIF checksums and network are validated before import",
    ],
  },
  {
    version: "v3.5.1",
    date: "2026-10-21",
    changes: ["HME Vault now always lists the first 20 receive addresses (m/44'/3'/0'/0/0–19), plus any used change addresses"],
  },
  {
    version: "v3.5.0",
    date: "2026-10-21",
    changes: [
      "HME Vault support: pair your Vault phone by QR (watch-only — public keys only) to see DOGE balances",
      "Send with HME Vault: the wallet shows an animated QR, the Vault signs offline, you scan the signed result back, and every output is checked before anything is broadcast",
    ],
  },
  {
    version: "v3.4.1",
    date: "2026-10-08",
    changes: [
      "Fixed \"no coins ready to spend\": the 4-hour wait now applies only to fresh mining rewards, not to ordinary transfers like your earlier consolidation sends",
    ],
  },
  {
    version: "v3.4.0",
    date: "2026-10-08",
    changes: [
      "The Send and Consolidate screens now pre-fill the fee with your node's own recommendation (currently ~0.5 DOGE per kB) instead of a hardcoded 1 DOGE — you can still type any fee you like",
    ],
  },
  {
    version: "v3.3.1",
    date: "2026-10-08",
    changes: [
      "If the dollar price can't be fetched, the wallet now just hides the ≈$ line instead of raising an error",
    ],
  },
  {
    version: "v3.3.0",
    date: "2026-10-08",
    changes: [
      "Every balance, coin list, history, and broadcast now goes 100% through your own NowNodes node and its address indexer — the free explorer services (and their quota walls and browser blocks) are gone entirely",
      "The US-dollar price now comes from your CoinMarketCap key instead of a free service",
    ],
  },
  {
    version: "v3.2.1",
    date: "2026-10-08",
    changes: [
      "Fixed the \"already spent\" send/consolidate error: every coin list is now double-checked against your own Dogecoin full node, so coins the explorers still show but were already spent get skipped",
    ],
  },
  {
    version: "v3.2.0",
    date: "2026-10-08",
    changes: [
      "Transaction lookups and broadcasts now go to your own Dogecoin full node (NowNodes) first, so the free-quota wall that stopped long consolidation runs no longer applies",
      "Fixed a build setting that hid saved keys from the server — this is why the node key was never actually being used",
      "The 240-confirmation maturity hold now works on the backup coin source too, by reading the chain height straight from the node",
    ],
  },
  {
    version: "v3.1.0",
    date: "2026-10-08",
    changes: [
      "Coin lookups, unspent-coin lists, and broadcasts now go through our own server relay, so explorer services that block browsers (or run out of free quota) no longer stop a send or consolidation run",
      "Broadcasts get a second and third opinion from other networks before reporting failure",
    ],
  },
  {
    version: "v3.0.0",
    date: "2026-10-08",
    changes: [
      "Consolidate everything: merges many small mining payouts into one large coin, batching smallest-first and chaining rounds until a single output is left",
      "\"Max inputs per transaction\" control (default 25) so large sends split into repeatable batches instead of one huge transaction",
      "Newly mined coins are held back until 240 confirmations (~4 hours), with a notice showing how much is still maturing",
      "Coin lookups now try three explorer services and retry through brief network hiccups instead of stopping a run",
      "Broadcast falls back to a second network if the first rejects the transaction, and spent coins are filtered out before signing",
      "Security packages updated; dependency scan now clean",
    ],
  },
  {
    version: "v2.9.0",
    date: "2026-10-07",
    changes: [
      "Wallet rebuilt as tabs: Balances, Receive, Send and History",
      "Receive tab shows your first unused address with a QR code and an optional amount or label",
      "History tab lists incoming and outgoing payments with links to the explorer",
      "Balance shown in US dollars alongside the DOGE amount",
      "Homepage gained an \"Import a seed phrase\" shortcut",
    ],
  },
  {
    version: "v2.8.0",
    date: "2026-10-07",
    changes: [
      "Sign with a seed phrase instead of a Ledger — the phrase stays in the tab and is never saved anywhere",
      "Reveal the WIF (private import key) for any address derived from an imported seed",
      "Seed mode signs whole batches hands-free, so consolidation runs without a button press per coin",
    ],
  },
  {
    version: "v2.7.0",
    date: "2026-10-07",
    changes: [
      "Send DOGE from here: pick a recipient, use max, adjust the fee, and choose which coins to spend",
      "Review, sign on the Ledger, and broadcast in one flow; change returns to your own change addresses",
      "Switched balance and transaction lookups from Trezor blockbook to Blockchair with BlockCypher as backup",
    ],
  },
  {
    version: "v2.1.0",
    date: "2026-07-19",
    changes: [
      "Pivoted the app from Litecoin to Dogecoin — reads DOGE held on a Ledger device",
      "Ledger over WebHID with the Dogecoin app: legacy P2PKH addresses (BIP44, coin type 3)",
      "Verify any derived address on-device before sharing",
      "Deep Scan walks accounts 0–4, both receive and change chains, with gap limit 20",
    ],
  },
  {
    version: "v2.0.0",
    date: "2026-07-19",
    changes: [
      "Prior release: read-only Litecoin wallet backed by a Ledger device",
      "Removed all EVM features (multi-chain send, multi-send, swap, scan & sweep, seed vault)",
    ],
  },
  {
    version: "v1.6.3",
    date: "2026-06-28",
    changes: [
      "Final EVM release: mobile polish across scanner, tabs, and headers",
    ],
  },
  {
    version: "v1.0.0",
    date: "2025-06-02",
    changes: [
      "Original EVM wallet release — BIP39/BIP44, multi-chain send, disperse, Ledger",
    ],
  },
];

export const Route = createFileRoute("/change-log")({
  head: () => ({
    meta: [
      { title: "Changelog — DOGE Ledger Reader" },
      { name: "description", content: "Version history and updates." },
      { property: "og:title", content: "Changelog — DOGE Ledger Reader" },
      { property: "og:description", content: "Version history and updates." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ChangeLogPage,
});

function ChangeLogPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6 sm:py-16">
        <h1 className="font-mono text-3xl font-bold tracking-tight md:text-5xl">Changelog</h1>
        <p className="mt-3 font-mono text-xs uppercase tracking-widest text-muted-foreground">
          Current release: {CURRENT_VERSION}
        </p>

        <div className="mt-10 space-y-6">
          {ENTRIES.map((entry) => (
            <Card key={entry.version}>
              <CardContent className="p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="font-mono text-lg font-semibold tracking-tight">{entry.version}</div>
                  <div className="font-mono text-xs text-muted-foreground">{entry.date}</div>
                </div>
                <ul className="mt-3 space-y-2 text-sm text-muted-foreground">
                  {entry.changes.map((change, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="text-primary">·</span>
                      <span>{change}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      </main>
    </div>
  );
}
