import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { HOME } from "@/lib/routes";

// Renova a sessão do Supabase a cada request e protege rotas.
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  // Sem credenciais configuradas: não tenta autenticar (permite ver a UI).
  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  ) {
    return response;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
          // Cabeçalhos anti-cache que o Supabase manda junto do cookie renovado
          Object.entries(headers ?? {}).forEach(([key, value]) =>
            response.headers.set(key, value),
          );
        },
      },
    },
  );

  // getClaims valida o JWT localmente (chave assimétrica ES256, JWKS em cache)
  // e renova o token quando está para expirar: sem ida ao servidor de Auth a
  // cada navegação, como acontecia com getUser().
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  const path = request.nextUrl.pathname;
  const isProtected = Object.values(HOME).some((home) => path.startsWith(home));
  const isAuthPage = path === "/login" || path === "/cadastro";

  if (!user && isProtected) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", path);
    return NextResponse.redirect(url);
  }

  // Já logado: a raiz decide a área pelo papel (o middleware não lê o perfil)
  if (user && isAuthPage) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}
