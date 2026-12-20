// Teste de carga das telas do aluno: /treino e /treino/[dayId].
//
//   npm run build && npm start        # noutro terminal (nunca medir com `next dev`)
//   npm run test:load
//
// Lê NEXT_PUBLIC_SUPABASE_* de .env.local e TEST_ALUNO_* de .env.test.local
// (os mesmos do Playwright). Variáveis de ambiente têm prioridade.
// Opcionais: BASE_URL, DAY_ID, VUS (10), DURATION (30s), THINK_TIME (0, em s),
// P95_MS (1800), ALLOW_REMOTE=1.
//
// Atenção: mesmo com o app local, as consultas vão para o Supabase do .env.local.
import http from "k6/http";
import encoding from "k6/encoding";
import { check, fail, sleep } from "k6";

const fileEnv = { ...readEnv("../.env.local"), ...readEnv("../.env.test.local") };
const env = (key, fallback) => __ENV[key] || fileEnv[key] || fallback;

const BASE_URL = env("BASE_URL", "http://localhost:3000").replace(/\/$/, "");
const SUPABASE_URL = env("NEXT_PUBLIC_SUPABASE_URL", "").replace(/\/$/, "");
const ANON_KEY = env("NEXT_PUBLIC_SUPABASE_ANON_KEY");
const EMAIL = env("TEST_ALUNO_EMAIL");
const PASSWORD = env("TEST_ALUNO_PASSWORD");
const THINK_TIME = Number(env("THINK_TIME", "0"));
const P95_MS = Number(env("P95_MS", "1800"));

// Texto que só aparece quando a tela renderizou de verdade. Com loading.tsx, um
// redirect ou notFound() pode chegar como HTTP 200, então o status não basta.
const MARKERS = { treino: "Bora treinar", treino_dia: "Concluir treino" };

const perPage = (page) => ({
  [`http_req_duration{page:${page}}`]: [`p(95)<${P95_MS}`],
  [`http_req_waiting{page:${page}}`]: [`p(95)<${P95_MS}`],
  [`http_req_failed{page:${page}}`]: ["rate<0.01"],
  [`checks{page:${page}}`]: ["rate>0.99"],
});

// Padrões iguais aos da medição de referência: 10 simultâneos, sem pausa.
export const options = {
  vus: Number(env("VUS", "10")),
  duration: env("DURATION", "30s"),
  summaryTrendStats: ["avg", "med", "p(95)", "p(99)", "max"],
  thresholds: { ...perPage("treino"), ...perPage("treino_dia") },
};

function readEnv(path) {
  let text;
  try {
    text = open(path);
  } catch {
    return {};
  }
  const vars = {};
  for (const line of text.split("\n")) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (match) vars[match[1]] = match[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  return vars;
}

// Mesmo formato que o @supabase/ssr grava no navegador: "base64-" + base64url
// da sessão, partido em pedaços de 3180 caracteres quando não cabe num cookie.
function sessionCookie(sessionJson) {
  const name = `sb-${SUPABASE_URL.replace(/^https?:\/\//, "").split(/[.:/]/)[0]}-auth-token`;
  const value = "base64-" + encoding.b64encode(sessionJson, "rawurl");
  if (value.length <= 3180) return `${name}=${value}`;
  const chunks = value.match(/.{1,3180}/g);
  return chunks.map((chunk, i) => `${name}.${i}=${chunk}`).join("; ");
}

function get(path, page, cookie) {
  const res = http.get(`${BASE_URL}${path}`, {
    headers: { Cookie: cookie },
    redirects: 0, // um 307 para /login não pode contar como página rápida
    tags: { page, name: page },
  });
  const ok = check(
    res,
    {
      "status 200": (r) => r.status === 200,
      "tela renderizada": (r) => String(r.body).includes(MARKERS[page]),
    },
    { page },
  );
  return { res, ok };
}

export function setup() {
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(BASE_URL);
  if (!local && env("ALLOW_REMOTE") !== "1") {
    fail(`BASE_URL ${BASE_URL} não é local. Use ALLOW_REMOTE=1 se for intencional.`);
  }
  if (!SUPABASE_URL || !ANON_KEY || !EMAIL || !PASSWORD) {
    fail("Faltam NEXT_PUBLIC_SUPABASE_URL/ANON_KEY (.env.local) ou TEST_ALUNO_EMAIL/PASSWORD (.env.test.local).");
  }

  const login = http.post(
    `${SUPABASE_URL}/auth/v1/token?grant_type=password`,
    JSON.stringify({ email: EMAIL, password: PASSWORD }),
    { headers: { apikey: ANON_KEY, "Content-Type": "application/json" }, tags: { name: "login" } },
  );
  if (login.status !== 200) fail(`Login do aluno de teste falhou: HTTP ${login.status}`);
  const cookie = sessionCookie(login.body);

  // Falha aqui, antes da carga, se o cookie ou a conta não servirem.
  const home = get("/treino", "treino", cookie);
  if (!home.ok) fail(`/treino não renderizou (HTTP ${home.res.status}). O aluno está vinculado a um personal?`);

  const dayId = env("DAY_ID") || (String(home.res.body).match(/href="\/treino\/([0-9a-f]{8}-[0-9a-f-]{27})"/) || [])[1];
  if (!dayId) fail("Aluno de teste sem dia de treino na ficha atual. Monte uma ficha ou passe DAY_ID.");
  if (!get(`/treino/${dayId}`, "treino_dia", cookie).ok) {
    fail("/treino/[dayId] não renderizou (dia de outro aluno ou mensalidade bloqueada?).");
  }
  return { cookie, dayId };
}

export default function ({ cookie, dayId }) {
  get("/treino", "treino", cookie);
  sleep(THINK_TIME);
  get(`/treino/${dayId}`, "treino_dia", cookie);
  sleep(THINK_TIME);
}
