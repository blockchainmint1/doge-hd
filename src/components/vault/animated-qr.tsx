import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { toParts } from "@/lib/vault/qr-parts";

/** Static QR for short payloads; cycles HMQR2 frames (~700ms) for long ones. */
export function AnimatedQr({ text, size = 280 }: { text: string; size?: number }) {
  const parts = useMemo(() => toParts(text), [text]);
  const [frame, setFrame] = useState(0);
  const [src, setSrc] = useState("");

  useEffect(() => {
    setFrame(0);
    if (parts.length <= 1) return;
    const t = setInterval(() => setFrame((f) => (f + 1) % parts.length), 700);
    return () => clearInterval(t);
  }, [parts]);

  useEffect(() => {
    QRCode.toDataURL(parts[frame] ?? "", { margin: 2, width: size, errorCorrectionLevel: "L" })
      .then(setSrc)
      .catch(() => setSrc(""));
  }, [parts, frame, size]);

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="rounded-md bg-card p-2">
        {src && <img src={src} width={size} height={size} alt="Transaction QR for HME Vault" />}
      </div>
      {parts.length > 1 && (
        <p className="font-mono text-xs text-muted-foreground">
          Part {frame + 1} of {parts.length} — keep the Vault camera pointed here
        </p>
      )}
    </div>
  );
}
