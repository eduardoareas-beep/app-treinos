import type { ReactNode } from "react";
import { Logo } from "@/components/Icons";

// Moldura das telas de conta (entrar, criar conta, senha, convite).
export default function AuthCard({
  title,
  className = "p-6",
  children,
}: {
  title?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid min-h-screen place-items-center px-5 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center">
          <Logo />
        </div>
        <div className={`card ${className}`}>
          {title && <h1 className="mb-1 text-lg font-bold">{title}</h1>}
          {children}
        </div>
      </div>
    </div>
  );
}
