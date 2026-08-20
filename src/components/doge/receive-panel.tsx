import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Copy, ExternalLink } from "lucide-react";
import { explorerUrl } from "@/lib/doge/explorer";

export type ReceiveAddress = {
  address: string;
  path: string;
  used: boolean;
};

export function ReceivePanel({ addresses }: { addresses: ReceiveAddress[] }) {
  const receiveOnly = useMemo(
    () => addresses.filter((a) => /\/0\/\d+$/.test(a.path)),
    [addresses],
  );
  const list = receiveOnly.length > 0 ? receiveOnly : addresses;

  const firstUnused = useMemo(
    () => list.find((a) => !a.used)?.address ?? list[0]?.address ?? "",
    [list],
  );

  const [selected, setSelected] = useState<string>(firstUnused);
  const [amount, setAmount] = useState("");
  const [label, setLabel] = useState("");
  const [qr, setQr] = useState<string>("");

  useEffect(() => {
    setSelected((cur) => (list.some((a) => a.address === cur) ? cur : firstUnused));
  }, [firstUnused, list]);

  const uri = useMemo(() => {
    if (!selected) return "";
    const params = new URLSearchParams();
    if (amount && Number(amount) > 0) params.set("amount", amount);
    if (label) params.set("label", label);
    const q = params.toString();
    return `dogecoin:${selected}${q ? `?${q}` : ""}`;
  }, [selected, amount, label]);

  useEffect(() => {
    let cancelled = false;
    if (!uri) {
      setQr("");
      return;
    }
    QRCode.toDataURL(uri, { width: 512, margin: 1 })
      .then((url) => {
        if (!cancelled) setQr(url);
      })
      .catch(() => {
        if (!cancelled) setQr("");
      });
    return () => {
      cancelled = true;
    };
  }, [uri]);

  if (list.length === 0) {
    return (
      <Card className="p-4 sm:p-6">
        <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
          Receive
        </p>
        <p className="mt-3 text-sm text-muted-foreground">
          Connect a Ledger or import a seed phrase first — receive addresses come
          from your own wallet.
        </p>
      </Card>
    );
  }

  return (
    <Card className="p-4 sm:p-6">
      <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
        Receive DOGE
      </p>

      <div className="mt-6 grid gap-6 sm:grid-cols-[auto_1fr] sm:items-start">
        <div className="mx-auto rounded-lg bg-white p-3 sm:mx-0">
          {qr ? (
            <img src={qr} alt="Dogecoin payment QR code" className="h-44 w-44" />
          ) : (
            <div className="h-44 w-44" />
          )}
        </div>

        <div className="space-y-4">
          <div>
            <Label className="font-mono text-xs uppercase tracking-widest">
              Address
            </Label>
            <select
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
              className="mt-2 w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs"
            >
              {list.map((a) => (
                <option key={a.path} value={a.address}>
                  {a.path} {a.used ? "· used" : "· fresh"} — {a.address}
                </option>
              ))}
            </select>
            <div className="mt-2 break-all font-mono text-sm">{selected}</div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="rcv-amt" className="font-mono text-xs uppercase tracking-widest">
                Amount (optional)
              </Label>
              <Input
                id="rcv-amt"
                inputMode="decimal"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                className="mt-2 font-mono"
              />
            </div>
            <div>
              <Label htmlFor="rcv-label" className="font-mono text-xs uppercase tracking-widest">
                Label (optional)
              </Label>
              <Input
                id="rcv-label"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="mt-2 font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              className="font-mono text-xs"
              onClick={() => {
                navigator.clipboard.writeText(selected);
                toast.success("Address copied");
              }}
            >
              <Copy className="mr-1 h-3 w-3" /> Copy address
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="font-mono text-xs"
              onClick={() => {
                navigator.clipboard.writeText(uri);
                toast.success("Payment URI copied");
              }}
            >
              <Copy className="mr-1 h-3 w-3" /> Copy payment URI
            </Button>
            <a
              href={explorerUrl(selected)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center rounded-md border border-input bg-background px-2.5 py-1 font-mono text-xs transition-colors hover:bg-accent"
            >
              <ExternalLink className="mr-1 h-3 w-3" /> Explorer
            </a>
          </div>
        </div>
      </div>
    </Card>
  );
}
