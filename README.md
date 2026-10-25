# Treino — App de fichas de treino (estilo mFit)

App para **personal trainers** montarem e acompanharem os treinos de clientes.
Dois papéis, cada um no seu próprio aparelho:

- **Personal**: cadastra clientes, monta a biblioteca de exercícios e monta
  fichas (Treino A/B/C → exercícios com séries, reps, carga e descanso).
- **Cliente**: cria a própria conta com um código de convite, vê e executa o
  treino que foi montado pra ele — marca séries, usa o cronômetro de
  descanso, registra a carga usada.

## Stack

- **Next.js 14** (App Router) + **TypeScript**
- **Tailwind CSS** (tema escuro, acento lime)
- **Supabase** (Postgres + Auth + Row Level Security)

---

## 1. Criar o projeto no Supabase

1. Acesse [supabase.com](https://supabase.com) e crie um projeto (plano free serve).
2. Em **Project Settings → API**, copie:
   - **Project URL**
   - a chave **anon / public**
3. Cole no arquivo `.env.local` (na raiz do projeto):

   ```
   NEXT_PUBLIC_SUPABASE_URL=https://SEU-PROJETO.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=sua-anon-public-key
   ```

## 2. Criar as tabelas e as regras de segurança

1. No Supabase, abra **SQL Editor → New query**.
2. Cole **todo** o conteúdo de [`supabase/schema.sql`](supabase/schema.sql) e
   clique em **Run**. Isso cria as tabelas, o gatilho de criação de perfil, a
   função de vínculo por código (`claim_student`) e todas as políticas de RLS.

## 3. (Recomendado para testar) Desligar confirmação de e-mail

Para conseguir logar imediatamente após o cadastro, em
**Authentication → Providers → Email**, desative **"Confirm email"**.
(Em produção, deixe ligado.)

## 4. Rodar

```bash
npm install
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000).

---

## Como usar

1. **Crie uma conta como "Sou personal"** em `/cadastro`.
2. Em **Alunos**, cadastre um cliente — ele ganha um **código** de 6 caracteres.
3. Em **Exercícios**, monte sua biblioteca (botão "Carregar biblioteca" já
   popula ~50 exercícios com fotos reais de demonstração).
4. Abra o cliente → **Nova ficha** → adicione **dias de treino** (A, B, C...)
   e, em cada um, os **exercícios** com séries/reps/carga/descanso.
5. Passe o **código** para o cliente. Ele cria conta em **"Sou aluno"**,
   informa o código (ou vincula depois em `/treino`), e passa a ver e
   executar os treinos pelo próprio celular.

## Estrutura

```
app/
  page.tsx                      # landing (redireciona se já logado)
  login/  cadastro/             # auth (personal e aluno)
  painel/                       # área do personal (guard: role=personal)
    page.tsx                    # resumo
    alunos/                     # lista, detalhe e construtor de ficha
    exercicios/                 # biblioteca
  treino/                       # área do cliente (guard: role=aluno)
    page.tsx                    # lista de treinos + vínculo por código
    [dayId]/                    # execução do treino
components/                     # UI (client components)
lib/
  supabase/{client,server,middleware}.ts
  auth.ts                       # requireUser / requirePersonal / requireAluno
  types.ts
  exercisesSeed.ts  exerciseMedia.ts
supabase/schema.sql              # rode isto no Supabase
middleware.ts                    # renova sessão e protege rotas
public/exercises/                # fotos de demonstração (free-exercise-db, MIT)
```

## Fase 3 — calendário, adesão, evolução, chat e notificações

### Configurar

1. **Banco:** rode de novo o `supabase/schema.sql` inteiro no SQL Editor. Ele é
   idempotente e cria as tabelas novas (`workout_schedule`, `session_sets`,
   `threads`, `messages`, `notifications`…), as funções e o bucket `chat`. Os treinos
   antigos são convertidos em séries automaticamente.
2. **Realtime:** em **Database → Publications → supabase_realtime**, confira se
   `messages` e `notifications` estão marcadas (o SQL tenta marcar sozinho).
3. **Variáveis** (`.env.local` e também na Vercel → Settings → Environment Variables):
   - `SUPABASE_SERVICE_ROLE_KEY` — Supabase → Project Settings → API → `service_role`.
     Só no servidor; nunca com prefixo `NEXT_PUBLIC_`.
   - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` — chaves do push
     (`npx web-push generate-vapid-keys`).
   - `CRON_SECRET` — texto aleatório; a Vercel o envia ao chamar o cron.
4. **Cron:** `vercel.json` agenda `/api/cron/daily` todo dia às 10:00 UTC (7h em Brasília):
   lembrete de treino, início de nova fase e, às segundas, resumo de adesão para o personal.

Sem a service role ou as chaves VAPID, tudo funciona, exceto o push: os avisos
continuam no sino 🔔.

### O que mudou

- **Agenda da ficha** (construtor de ficha): início, duração em semanas e modo
  *Dias fixos* (seg = A, qua = B…) ou *Rotação* (A → B → C). Ficha com início no
  futuro só aparece para o aluno no dia. Duplicar uma ficha com término cria a
  próxima fase.
- **Aluno:** card "Hoje" com o treino do dia, faixa da semana, registro de reps e kg
  por série (pré-preenchido com a última vez), recordes, comentário pós-treino e a
  tela **Evolução** (`/treino/progresso`).
- **Personal:** adesão no início do painel (em dia / atenção / em risco / sumido),
  filtros na lista de alunos e as abas **Frequência** (heatmap de 12 semanas e meta
  semanal) e **Evolução** no perfil do aluno.
- **Mensagens:** chat em tempo real personal ↔ aluno, grupos (inclusive só de avisos)
  e envio de fotos.
- **Notificações:** sino nas duas áreas, push via PWA (no iPhone, só depois de
  "Adicionar à Tela de Início") e preferências em *Notificações*.

## Fase 4 — IA para gerar e importar fichas

### Configurar
1. Rode de novo o `supabase/schema.sql` (cria `ai_usage`, `import_jobs` e o bucket `imports`).
2. Crie uma chave em **console.groq.com → API Keys** e coloque `GROQ_API_KEY` no
   `.env.local` e na Vercel (Production). Só no servidor; nunca com `NEXT_PUBLIC_`.
   Opcional: `GROQ_MODEL` e `GROQ_VISION_MODEL` trocam os modelos padrão.

### O que tem
- **Gerar com IA** (perfil do aluno → Treinos): descreva o aluno, e a IA monta um rascunho
  considerando anamnese, PAR-Q e a sua biblioteca. Dá para pedir ajustes antes de criar a ficha.
- **Importar fichas** (Alunos → Importar fichas): fotos, PDFs, XLSX ou CSV (até 10 arquivos de
  10 MB). A IA transcreve, você confere, escolhe o aluno (ou cria um novo) e salva.
- Nada é gravado sem a sua confirmação. Limite de 30 usos de IA por personal a cada 24 h.
  Os arquivos importados são apagados pelo cron após 7 dias.
- Provedor: **Groq**. As fichas são montadas pelo `openai/gpt-oss-120b`, com saída estruturada
  estrita (o JSON sempre segue o schema e ainda é validado com Zod). Fotos passam antes pelo
  modelo de visão `qwen/qwen3.8-27b`, que só transcreve o texto. PDFs têm o texto extraído no
  servidor; PDF escaneado (só imagem) precisa ser enviado como foto.

## Cobrança e inadimplência

Detalhes em `docs/specs-proximas-features.md` (seção 1) e `docs/specs-welltrainer-alta.md` (seção 1).

- **Sem Asaas:** Financeiro → *Nova mensalidade* cria uma mensalidade recorrente manual. O cron diário
  (`/api/cron/daily`) cria a cobrança do ciclo 5 dias antes do vencimento (idempotente) e envia a régua de
  lembretes (D-3, D0, D+1, D+3, D+7, no máximo 1 push por aluno por dia). Configurações → Cobrança define a
  política de atraso (só avisar, ou bloquear o treino depois de N dias), os lembretes e a chave Pix.
- **Com Asaas (conta própria do personal):** defina `PAYMENT_KEY_SECRET` (`openssl rand -base64 32`) no servidor.
  Em Configurações → Cobrança o personal cola a chave de API (sandbox ou produção) e cadastra no Asaas a URL e o
  token do webhook mostrados na tela (`/api/webhooks/asaas`, header `asaas-access-token`).
- Rode o `supabase/schema.sql` de novo (é idempotente) para criar as tabelas e funções.

## Recuperação e alteração de senha

- **Esqueci minha senha** (`/esqueci-senha`, link na tela de login): envia o e-mail de recuperação.
  A tela sempre responde do mesmo jeito, para não revelar quais e-mails têm conta.
- O link do e-mail passa por `/auth/callback`, abre uma sessão de recuperação e leva a
  `/redefinir-senha`. Essa tela só aceita sessões vindas do link (válidas por 30 min), não
  quem apenas está logado.
- **Alterar senha** (Configurações → Conta): pede a senha atual antes de trocar.
- Regras: mínimo de 8 caracteres, com letras e números.

### Configurar no Supabase (Authentication)
1. **URL Configuration → Redirect URLs:** adicione `http://localhost:3000/**` (e a porta que usar)
   e o domínio de produção, ex.: `https://app-eight-henna-76.vercel.app/**`.
2. **Site URL:** o domínio de produção (os links dos e-mails usam esse endereço).
3. **SMTP próprio** (Authentication → Emails → SMTP Settings): o SMTP padrão envia poucos
   e-mails por hora e **não deixa editar os modelos**.
4. **Email Templates → Reset Password** (depois do SMTP; funciona em qualquer aparelho): troque o link por
   `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=/redefinir-senha`.
   Sem essa troca, o link padrão também funciona, mas só no mesmo navegador em que a
   recuperação foi pedida.

## Próximos passos

Ver `docs/specs-trainerize.md` (itens fora do escopo de cada feature).

## App iOS

A pasta `ios/` é um projeto **Capacitor** (Swift Package Manager, sem CocoaPods). O app abre o
site de produção (`server.url` em `capacitor.config.json`) num WebView em tela cheia, então
mudanças no site já aparecem no app. `ios-shell/index.html` só aparece quando o app abre sem
internet.

- Bundle ID: `com.eduardoareas.treino` · iOS 15+ · iPhone só na vertical, tema escuro.
- Precisa do **Xcode** completo (App Store), não só das Command Line Tools.

Rodar no simulador ou no iPhone:

```bash
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
npm run ios:sync
npm run ios:open
```

No Xcode: **App → Signing & Capabilities → Team** com seu Apple ID, escolha o simulador ou o
iPhone conectado e clique em ▶. Com Apple ID grátis, o app instalado no iPhone vale 7 dias.
Publicar na App Store exige o Apple Developer Program (US$ 99/ano).

Limites do WebView: o **push** do site não funciona dentro do app iOS (só no PWA instalado pelo
Safari ou com push nativo via APNs). O login por link de e-mail abre no Safari.

## App Android (APK)

A pasta `android/` é um projeto **TWA** (Trusted Web Activity) gerado com o
[Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap). O APK abre o site de produção em
tela cheia pelo Chrome, então mudanças no site já aparecem no app sem gerar APK novo.

- Pacote: `com.eduardoareas.treino` · abre em `/` (aluno → `/treino`, personal → `/painel`).
- `public/.well-known/assetlinks.json` liga o app ao domínio. Sem ele publicado, o app mostra a
  barra de endereço do Chrome no topo.
- A chave de assinatura (`android/treino.keystore`) e a senha (`android/keystore.env`) **não vão
  para o Git**. Guarde uma cópia segura: sem ela não dá para atualizar o app já instalado nem
  publicar na Play Store.

Gerar uma nova versão (aumente `appVersionCode` e `appVersion` em `android/twa-manifest.json`):

```bash
cd android
export JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home
bubblewrap update --skipVersionUpgrade
set -a; . ./keystore.env; set +a
bubblewrap build --skipPwaValidation
```

Saída: `app-release-signed.apk` (instalação direta) e `app-release-bundle.aab` (Play Store).
