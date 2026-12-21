import { myBillingStatus, requireAluno } from "@/lib/auth";
import BillingBanner from "@/components/BillingBanner";
import OfflineManager from "@/components/OfflineManager";
import AlunoSideNav from "@/components/AlunoSideNav";

export default async function TreinoLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Garante papel "aluno" (middleware já protege a rota, isso reforça o papel certo).
  const { supabase } = await requireAluno();
  // Último acesso, usado no risco de churn. A função grava no máximo 1x por hora;
  // falha aqui nunca bloqueia a tela.
  const [, billing] = await Promise.all([
    supabase.rpc("touch_last_seen").then(
      () => undefined,
      () => undefined,
    ),
    // Faixa de mensalidade em atraso; sem a função ou com erro, não mostra nada.
    myBillingStatus(),
  ]);

  return (
    <div className="min-h-screen">
      <AlunoSideNav />
      {/* md:ml-60: espaço da sidebar fixa no desktop */}
      <div className="md:ml-60">
        {(billing === "atrasado" || billing === "bloqueado") && <BillingBanner status={billing} />}
        <div className="mx-auto max-w-2xl">
          <OfflineManager />
        </div>
        {/* pb-20 md:pb-6: espaço da bottom-nav fixa no mobile, que some no desktop */}
        <main className="mx-auto max-w-2xl px-5 pb-20 py-6 md:pb-6">{children}</main>
      </div>
    </div>
  );
}
