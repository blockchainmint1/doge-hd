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
    version: "v2.0.0",
    date: "2026-07-19",
    changes: [
      "Rewired the app as a read-only Litecoin wallet backed by a Ledger device",
      "Removed all EVM features (multi-chain send, multi-send, swap, scan & sweep, seed vault)",
      "Ledger over WebHID with the Litecoin app: native SegWit (BIP84), wrapped SegWit (BIP49), and legacy (BIP44) accounts",
      "Live balances and tx counts via the public litecoinspace.org API",
      "Verify any derived address on-device before sharing",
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
      { title: "Changelog — LTC Ledger Reader" },
      { name: "description", content: "Version history and updates." },
      { property: "og:title", content: "Changelog — LTC Ledger Reader" },
      { property: "og:description", content: "Version history and updates." },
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
