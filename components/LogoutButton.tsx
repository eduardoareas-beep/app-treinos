"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Logout } from "@/components/Icons";

export default function LogoutButton({
  className = "",
  withLabel = true,
}: {
  className?: string;
  withLabel?: boolean;
}) {
  const router = useRouter();
  async function signOut() {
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
