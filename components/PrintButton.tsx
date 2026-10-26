"use client";

import { Print } from "@/components/Icons";

export default function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="btn-primary">
      <Print width={18} height={18} />
      Imprimir / PDF
    </button>
  );
}
