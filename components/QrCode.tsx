"use client";

import { useEffect, useState } from "react";

/** QR code de um texto (o link do convite). Gera a imagem no navegador. */
export default function QrCode({ value, size = 192 }: { value: string; size?: number }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    import("qrcode")
      .then((m) => (m.default ?? m).toDataURL(value, { width: size * 2, margin: 1 }))
      .then((url) => alive && setSrc(url))
      .catch(() => alive && setSrc(null));
    return () => {
      alive = false;
    };
  }, [value, size]);

  if (!src) return <div style={{ width: size, height: size }} className="rounded-xl bg-white/90" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="QR code do convite" width={size} height={size} className="rounded-xl bg-white p-2" />;
}
