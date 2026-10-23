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
2. **Email Templates → Reset Password** (recomendado, funciona em qualquer aparelho): troque o link por
   `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery&next=/redefinir-senha`
   e confira se o **Site URL** é o domínio de produção. Sem essa troca, o link padrão também
   funciona, mas só no mesmo navegador em que a recuperação foi pedida.
3. O SMTP padrão do Supabase envia poucos e-mails por hora. Para produção, configure um SMTP
   próprio em **Project Settings → Authentication → SMTP**.

## Próximos passos

Ver `docs/specs-trainerize.md` (itens fora do escopo de cada feature).
