// Modo de manutenção (MAINTENANCE_MODE=1): usado na janela de troca do banco,
// para nada ser gravado depois do dump. O servidor responde 503; as escritas
// diretas do navegador são barradas no banco (supabase/maintenance/freeze.sql),
// que levanta MAINTENANCE_ERROR.
export const MAINTENANCE_ERROR = "manutencao_em_andamento";

// O service worker precisa continuar atualizando e o app, instalável.
const ALWAYS_ALLOWED = ["/sw.js", "/manifest.webmanifest"];

export const isMaintenanceOn = (value: string | undefined) => value === "1";

const PAGE = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Em manutenção</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0a0b0d;color:#e4e4e7;
font-family:-apple-system,system-ui,sans-serif;text-align:center;padding:24px}p{color:#a1a1aa}</style></head>
<body><div><h1>Em manutenção</h1><p>Voltamos em alguns minutos. Treinos salvos no aparelho não se perdem.</p>
</div></body></html>`;

// null = deixar a requisição seguir.
export function maintenanceResponse(pathname: string, method: string): Response | null {
  if (ALWAYS_ALLOWED.includes(pathname)) return null;
  const headers = { "Cache-Control": "no-store", "Retry-After": "600" };
  if (pathname.startsWith("/api/") || method !== "GET") {
    return Response.json({ error: MAINTENANCE_ERROR }, { status: 503, headers });
  }
  return new Response(PAGE, { status: 503, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
}
