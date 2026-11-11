import { requirePersonal } from "@/lib/auth";
import SideNav from "@/components/SideNav";

export default async function PainelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePersonal();

  return (
    <div className="min-h-screen bg-ink-950">
      <SideNav />
      {/* pt-[4.5rem]+notch: espaço do header mobile; pb-20+home-indicator: espaço da
          bottom-nav mobile; md:pl-60: espaço da sidebar desktop; md:pt-0/md:pb-0: sem
          header/bottom-nav no desktop (área segura não se aplica lá) */}
      <main className="px-4 pb-[calc(5rem+env(safe-area-inset-bottom))] pt-[calc(4.5rem+env(safe-area-inset-top))] md:pb-8 md:pl-60 md:pt-8">
        <div className="mx-auto max-w-5xl">{children}</div>
      </main>
    </div>
  );
}
