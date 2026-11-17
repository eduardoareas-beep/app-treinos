"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Logout } from "@/components/Icons";
import { clearOfflineData, listQueue } from "@/lib/offline";
import { confirmDialog } from "@/lib/confirmDialog";

export default function LogoutButton({
  className = "",
  withLabel = true,
}: {
  className?: string;
  withLabel?: boolean;
}) {
  const router = useRouter();
  async function signOut() {
    const pending = (await listQueue().catch(() => [])).length;
    if (pending > 0) {
      const ok = await confirmDialog({
        title: `${pending} treino${pending === 1 ? " ainda não foi enviado" : "s ainda não foram enviados"}`,
        description: `Se sair agora, ${pending === 1 ? "ele será perdido" : "eles serão perdidos"}.`,
        confirmLabel: "Sair mesmo assim",
        danger: true,
      });
      if (!ok) return;
    }
    // Apaga páginas guardadas, fila e rascunhos deste aparelho
    await clearOfflineData();
    await createClient().auth.signOut();
    router.replace("/login");
    router.refresh();
  }
  return (
    <button onClick={signOut} className={className} title="Sair">
      <Logout width={18} height={18} />
      {withLabel && <span>Sair</span>}
    </button>
  );
}
