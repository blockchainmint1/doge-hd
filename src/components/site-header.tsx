import { Link } from "@tanstack/react-router";
import { CURRENT_VERSION } from "@/lib/version";

export function SiteHeader() {
  return (
    <header className="border-b border-border">
      <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-4 sm:px-6 sm:py-5">
        <Link
          to="/"
          className="flex min-w-0 items-center gap-2 font-mono text-sm tracking-widest"
        >
          <span className="inline-block h-2 w-2 shrink-0 bg-primary" />
          <span className="truncate">DOGE LEDGER READER</span>
        </Link>
        <span className="shrink-0 font-mono text-[10px] uppercase tracking-widest text-muted-foreground sm:text-xs">
          <span>{CURRENT_VERSION}</span>
          <span className="hidden sm:inline"> · DOGECOIN</span>
        </span>
      </div>
    </header>
  );
}
