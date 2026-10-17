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
      {/* pt-14: espaço do header mobile; pb-20: espaço da bottom-nav mobile;
          md:pl-60: espaço da sidebar desktop; md:pt-0/md:pb-0: sem header/bottom-nav no desktop */}
      <main className="px-4 pb-20 pt-[4.5rem] md:pb-8 md:pl-60 md:pt-8">
        <div className="mx-auto max-w-5xl">{children}</div>
      </main>
    </div>
  );
}
