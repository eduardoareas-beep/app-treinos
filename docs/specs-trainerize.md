# Especificação — 5 features inspiradas no Trainerize

Escopo: as 5 features de prioridade alta que o Trainerize tem e o app ainda não tem.
Cada seção traz: objetivo, histórias de usuário, regras, modelo de dados (SQL para
`supabase/schema.sql`), telas/rotas, critérios de aceite e o que fica de fora.

Base atual relevante:
- `workouts` (ficha) → `workout_days` (A/B/C) → `workout_items` (exercícios). A ficha não tem datas; o aluno escolhe o dia em `/treino`.
- `session_logs` grava o treino concluído: `detail` é um JSON com **uma** carga em texto por exercício e só a contagem de séries feitas (`components/TreinoExec.tsx:126`). Não grava reps nem carga por série.
- O personal já tem permissão de leitura (RLS) em `session_logs` (`logs_personal_select`), mas nenhuma tela do painel lê esses dados.
- Helpers de RLS: `my_student_ids()` e `is_my_personal(p)`.

## Ordem sugerida

| Fase | Feature | Por quê nessa ordem |
|---|---|---|
| 1 | **3. Evolução de carga** (inclui registro por série) | Muda o formato do registro de treino; tudo o que vem depois lê esses dados. |
| 2 | **2. Painel de adesão — v1** (frequência + meta semanal) | Não depende do calendário. Dá valor rápido ao personal. |
| 3 | **1. Programa por calendário** | Cria o "treino planejado". Habilita "treinos perdidos" na adesão v2. |
| 4 | **4. Chat** | Independente, mas o push (5) usa as mensagens. |
| 5 | **5. Notificações push** | Depende de 1 (lembrete do treino do dia) e de 4 (mensagem recebida). |

---

## 1. Programa por calendário com entrega automática

### Objetivo
O personal monta um programa com data de início e duração. O app mostra ao aluno o **treino de hoje** e libera as fichas sozinho, sem o personal ativar nada na mão.

### Histórias
- Como personal, defino que a ficha começa em 03/11, dura 6 semanas e segue A na segunda, B na quarta e C na sexta.
- Como personal, deixo a próxima fase (outra ficha) agendada para começar quando a atual acabar.
- Como personal, escolho o modo **rotação** (A→B→C→A… sem dia fixo) para alunos com agenda irregular.
- Como aluno, abro o app e vejo no topo "Hoje: Treino B — Costas e bíceps", com um botão para começar.
- Como aluno, ainda consigo fazer outro treino da ficha fora do plano (ex.: repor o treino que perdi).

### Regras
- **Dois modos de agenda** por ficha:
  - `weekly`: cada dia da ficha fica preso a dias da semana (0 = domingo … 6 = sábado). Num mesmo dia da semana pode haver só um treino.
  - `rotation`: o treino de hoje é o próximo da sequência depois do último concluído; o padrão é no máximo um treino por dia.
- **Janela de validade:** `start_date` obrigatória quando a ficha é agendada; `weeks` opcional (sem `weeks` = sem data de término). `end_date = start_date + weeks*7 - 1`.
- **Visível para o aluno** = `active = true` e (`start_date` nula ou `start_date <= hoje`) e (`end_date` nula ou `end_date >= hoje`).
- **Entrega automática:** uma ficha com `start_date` no futuro aparece no painel como "Agendada" e só fica visível para o aluno a partir dessa data. Não precisa de cron: a visibilidade é calculada na consulta.
- **Fichas sobrepostas:** se mais de uma ficha estiver visível, vale a de `start_date` mais recente. O painel avisa sobre a sobreposição ao salvar.
- **Fuso horário:** "hoje" é calculado em `America/Sao_Paulo`, ou num futuro `profiles.timezone`. Nunca use a data UTC do servidor.
- **Ligação com o registro:** ao concluir, `session_logs.scheduled_date` recebe a data planejada que aquele treino cumpre:
  - se o aluno fez o treino planejado para hoje → hoje;
  - se fez um treino que estava pendente nos últimos 7 dias (reposição) → a data daquele dia perdido;
  - caso contrário → `null`, ou seja, treino extra.
- Fichas antigas (sem `start_date`) continuam funcionando como hoje: lista A/B/C, sem "treino de hoje".

### Modelo de dados
```sql
alter table public.workouts
  add column if not exists start_date    date,
  add column if not exists weeks         int check (weeks between 1 and 52),
  add column if not exists schedule_mode text not null default 'none'
    check (schedule_mode in ('none', 'weekly', 'rotation'));

-- Modo weekly: dia da ficha ↔ dia da semana
create table if not exists public.workout_schedule (
  workout_id  uuid not null references public.workouts (id) on delete cascade,
  weekday     smallint not null check (weekday between 0 and 6),
  day_id      uuid not null references public.workout_days (id) on delete cascade,
  primary key (workout_id, weekday)
);

alter table public.session_logs
  add column if not exists scheduled_date date,
  add column if not exists started_at     timestamptz;  -- duração do treino
```
- RLS de `workout_schedule`: o personal faz tudo nas fichas dele; o aluno só lê as fichas dele (mesmo padrão de `workout_days`).
- Lógica do "treino de hoje" num só lugar: `lib/schedule.ts`, com `getPlannedDays(workout, schedule, from, to)` → `{date, day_id}[]` e `getToday(...)`. Painel, adesão e push usam essa mesma função.

### Telas
- **Construtor de ficha** (`FichaBuilder.tsx`): nova seção "Agenda" com o modo (Sem agenda / Dias fixos / Rotação), a data de início, as semanas e, no modo dias fixos, uma grade Seg…Dom → seletor do dia da ficha.
- **Aba Treinos do aluno** (`components/aluno/TreinosTab.tsx`): selo do estado da ficha (Agendada / Ativa / Encerrada) e "Semana 3 de 6".
- **Home do aluno** (`app/treino/page.tsx`): card de destaque "Hoje" acima da lista atual; em dia de descanso, mostra "Descanso — próximo treino: quarta (B)". Faixa da semana com 7 bolinhas (feito / perdido / planejado / descanso).

### Critérios de aceite
- [ ] Ficha com início amanhã não aparece para o aluno hoje e aparece amanhã, sem nenhuma ação do personal.
- [ ] Modo dias fixos: numa quarta, o card "Hoje" mostra o dia ligado à quarta.
- [ ] Modo rotação: depois de concluir A, o card mostra B, mesmo no dia seguinte.
- [ ] Concluir o treino de hoje grava `scheduled_date = hoje`.
- [ ] Depois de `end_date`, a ficha some do aluno e aparece como "Encerrada" no painel.
- [ ] Fichas antigas sem agenda continuam funcionando como hoje.

### Fora do escopo (por enquanto)
Progressão automática de carga semana a semana, variações por semana (ex.: semana 4 = deload) e arrastar treinos no calendário.

### Decisões em aberto
- Quando o aluno faz o treino de hoje adiantado (ex.: no domingo, o treino de segunda), isso conta como cumprido?
- O personal precisa de uma visão de calendário mensal, ou basta a faixa semanal?

---

## 2. Painel de adesão para o personal

### Objetivo
Mostrar ao personal, em 5 segundos, **quem está treinando, quem está faltando e quem sumiu**.

### Histórias
- Como personal, abro o painel e vejo primeiro os alunos "em risco".
- Como personal, abro um aluno e vejo o calendário dos últimos 3 meses com os dias treinados.
- Como personal, defino uma meta semanal (ex.: 3x) para alunos sem calendário.

### Métricas (por aluno)
| Métrica | Cálculo |
|---|---|
| Treinos 7d / 30d | `count(session_logs)` no período |
| Último treino | `max(completed_at)` → "há N dias" |
| Planejados 30d | v2: dias planejados (feature 1) até hoje. v1: `weekly_target × semanas` |
| **Adesão 30d** | v2: treinos com `scheduled_date` não nula ÷ planejados. v1: `min(1, treinos ÷ planejados)` |
| Perdidos 30d (v2) | dias planejados sem log com aquele `scheduled_date` |
| Sequência | semanas seguidas batendo a meta (ou 100% do planejado) |

**Status** (nesta ordem de checagem):
1. `nao_vinculado`: `students.user_id` é nulo (o aluno não usou o código).
2. `sem_ficha`: nenhuma ficha visível.
3. `sumido`: sem nenhum treino há 10 dias ou mais (configurável).
4. `em_risco`: adesão abaixo de 50%.
5. `atencao`: adesão de 50% a 79%.
6. `em_dia`: adesão de 80% ou mais.

### Modelo de dados
```sql
alter table public.students
  add column if not exists weekly_target smallint check (weekly_target between 1 and 7);
```
- Cálculo em uma RPC `public.adherence_summary(p_from date, p_to date)` com `security invoker` (assim a RLS atual de `session_logs` vale). Ela devolve uma linha por aluno do personal logado. Na v2, os dias planejados vêm de `lib/schedule.ts` no servidor; se pesar, isso vira uma função SQL.
- Índice: `create index on public.session_logs (student_id, completed_at desc);`

### Telas
- **`/painel` (resumo):** 4 cards (Em dia / Atenção / Em risco / Sumidos), cada um com contagem e filtro. Lista "Precisa de atenção" ordenada por status e por dias sem treinar, com um botão de mensagem que abre o chat (feature 4).
- **`/painel/alunos`:** novas colunas na lista: status (bolinha colorida), adesão em % e último treino. Ordenar por qualquer uma delas.
- **Detalhe do aluno:** nova aba **"Frequência"** com um heatmap de 12 semanas (linhas = dias da semana) e as cores feito / perdido / extra / descanso. Abaixo, a lista dos últimos treinos: data, treino, séries feitas/total, duração e carga; ao clicar, abre o detalhe do treino.

### Critérios de aceite
- [ ] Aluno que nunca usou o código aparece como "Não vinculado", não como "Sumido".
- [ ] Aluno com meta de 3x que treinou 12 vezes em 30 dias aparece com cerca de 100% e "Em dia".
- [ ] O personal A nunca vê alunos ou registros do personal B (RLS testada com 2 contas).
- [ ] O painel carrega em menos de 1 s com 100 alunos e 5 mil registros (uma única RPC, sem N+1).

### Decisões em aberto
- Os 10 dias para "sumido" ficam fixos ou cada personal configura?
- O aluno também vê a própria adesão? (O Trainerize mostra.)

---

## 3. Evolução de carga por exercício

### Objetivo
Gráfico de carga e volume por exercício ao longo do tempo, para o personal e para o aluno, e mostrar **"da última vez: 40 kg × 10"** durante o treino.

### Problema no registro atual
O `detail` guarda **uma carga em texto livre por exercício** (ex.: `"20kg"`, `"20-22"`, `"elástico"`) e só a contagem de séries feitas. Sem reps nem carga por série, e sem `exercise_id`, não dá para calcular volume nem juntar o mesmo exercício entre fichas diferentes.

### Regras
- **Registro por série:** em `TreinoExec`, cada série ganha os campos **reps** e **kg** (numéricos, `inputmode="decimal"`), pré-preenchidos com o prescrito da ficha ou com o que o aluno fez da última vez. Marcar a série como feita salva os valores.
- **Identidade do exercício:** agrupar por `exercise_id`. Se for nulo (exercício apagado da biblioteca), agrupar pelo `name` normalizado (minúsculas, sem acento).
- **Métricas por sessão e exercício:**
  - Carga máxima = maior `load_kg` entre as séries feitas.
  - Volume = Σ(reps × load_kg) das séries feitas.
  - 1RM estimado (Epley) = `load × (1 + reps/30)` na melhor série; só mostrar quando reps ≤ 12.
  - Exercício sem carga (peso do corpo, `load_kg` nulo) → o gráfico mostra o total de reps.
- **Recorde pessoal (PR):** se a carga máxima ou o 1RM passa o maior valor anterior, mostrar um selo "Novo recorde!" na tela de sucesso.
- **Registros antigos:** a migração tenta ler o primeiro número do texto (`"22,5 kg"` → 22.5). Se não houver número, a carga fica nula. As séries antigas viram `sets_done` linhas com a mesma carga e reps nulas.

### Modelo de dados
Tabela própria em vez de JSON, para os gráficos consultarem direto:
```sql
create table if not exists public.session_sets (
  id             uuid primary key default gen_random_uuid(),
  session_id     uuid not null references public.session_logs (id) on delete cascade,
  student_id     uuid not null references public.students (id) on delete cascade,
  exercise_id    uuid references public.exercises (id) on delete set null,
  exercise_name  text not null,
  set_index      smallint not null,
  reps           smallint,
  load_kg        numeric(6,2),
  done           boolean not null default true,
  performed_at   timestamptz not null default now()
);
create index on public.session_sets (student_id, exercise_id, performed_at);
create index on public.session_sets (student_id, exercise_name, performed_at);
```
- RLS: mesmo padrão de `session_logs` (o aluno faz tudo nos próprios registros; o personal só lê os dos seus alunos).
- `session_logs.detail` continua existindo por compatibilidade, como resumo.
- Salvar o treino deve ser atômico: uma RPC `finish_session(day_id, scheduled_date, started_at, sets jsonb)` que insere o log e as séries numa só transação. Hoje é um `insert` solto no cliente.

### Telas
- **`TreinoExec`:** linha por série `[✓] 1  [10] reps  [40] kg`; abaixo do nome do exercício, "Última vez: 40 kg × 10, 10, 8".
- **Detalhe do aluno → nova aba "Evolução":** seletor de exercício (ordenado pelos mais feitos), escolha da métrica (Carga máx / Volume / 1RM est.), período (3m / 6m / 1a / tudo) e o gráfico. Reaproveitar `components/LineChart.tsx`. Cards com o recorde, a primeira e a última carga e a variação em %.
- **Aluno:** nova rota `/treino/progresso` com a mesma visão, só dos próprios dados.

### Critérios de aceite
- [ ] Fazer o supino com 3 séries (10×40, 10×40, 8×42.5) grava 3 linhas; a carga máxima é 42.5 e o volume é 1140.
- [ ] O gráfico do supino junta sessões da ficha antiga e da nova (mesmo `exercise_id`).
- [ ] Registros antigos aparecem no gráfico depois da migração, quando havia número na carga.
- [ ] A dica "Última vez" aparece já no 2º treino.
- [ ] Se faltar internet ao concluir, nada é salvo pela metade (RPC atômica) e o aluno pode tentar de novo sem perder o que digitou.

### Fora do escopo
Unidade em libras, RPE/RIR por série, drop-set e bi-set como estrutura própria.

---

## 4. Chat personal ↔ aluno (mais grupos)

### Objetivo
Comunicação dentro do app, ligada ao contexto do treino, para o personal não depender do WhatsApp.

### Histórias
- Como aluno, mando uma mensagem ao meu personal e recebo a resposta em tempo real.
- Como aluno, ao terminar o treino, deixo um comentário ("senti o ombro no desenvolvimento") que chega ao personal ligado àquele treino.
- Como personal, crio o grupo "Turma manhã", adiciono alunos e mando avisos.
- Como personal, crio um grupo **só de avisos**, em que só eu posto.
- Como personal, vejo no menu quantas conversas não lidas tenho.

### Regras
- Cada aluno vinculado tem **uma** conversa direta com o seu personal, criada sob demanda na primeira mensagem.
- Só o personal cria grupos e escolhe os membros entre os próprios alunos.
- Grupo com `announce_only = true`: só o personal posta.
- Mensagem: texto (até 4.000 caracteres), com anexo opcional de imagem (até 5 MB) e referência opcional a um `session_log`.
- O remetente pode apagar a própria mensagem (fica "mensagem apagada"); o personal pode apagar qualquer mensagem nos seus grupos.
- Lida/não lida por membro, com `last_read_at`.
- Aluno não vinculado (`user_id` nulo) não tem chat.

### Modelo de dados
```sql
create table if not exists public.threads (
  id             uuid primary key default gen_random_uuid(),
  personal_id    uuid not null references public.profiles (id) on delete cascade,
  kind           text not null check (kind in ('direct', 'group')),
  student_id     uuid references public.students (id) on delete cascade, -- só direct
  name           text,                                                    -- só group
  announce_only  boolean not null default false,
  created_at     timestamptz not null default now(),
  unique (student_id)  -- uma conversa direta por aluno
);

create table if not exists public.thread_members (
  thread_id     uuid not null references public.threads (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  last_read_at  timestamptz not null default now(),
  muted         boolean not null default false,
  primary key (thread_id, user_id)
);

create table if not exists public.messages (
  id              uuid primary key default gen_random_uuid(),
  thread_id       uuid not null references public.threads (id) on delete cascade,
  sender_id       uuid not null references auth.users (id),
  body            text check (char_length(body) <= 4000),
  attachment_url  text,
  session_log_id  uuid references public.session_logs (id) on delete set null,
  deleted_at      timestamptz,
  created_at      timestamptz not null default now()
);
create index on public.messages (thread_id, created_at desc);
```
- RLS:
  - `threads`: ver e participar só sendo membro.
  - `messages`: select se for membro da conversa; insert se `sender_id = auth.uid()`, se for membro e, quando `announce_only`, se for o personal.
- Helper `is_thread_member(t uuid)` com `security definer`, no mesmo estilo dos atuais.
- RPC `get_or_create_direct_thread(student_id)`: cria a conversa e os 2 membros de forma atômica.
- **Tempo real:** Supabase Realtime (`postgres_changes` em `messages`, filtrado por `thread_id`). A RLS é respeitada no Realtime.
- Anexos: novo bucket privado `chat`, com caminho `{thread_id}/{arquivo}`, URL assinada (como `lib/supabase/storage.ts`) e política "é membro da conversa".

### Telas
- **Personal:** nova entrada "Mensagens" no `SideNav` com contador de não lidas. `/painel/mensagens` com a lista de conversas à esquerda e a conversa à direita. Botão "Mensagem" no perfil do aluno e na lista de adesão.
- **Aluno:** ícone de chat no cabeçalho de `/treino` com contador; `/treino/mensagens` (direto com o personal mais os grupos).
- **Tela de sucesso do treino:** campo opcional "Como foi o treino?" que envia uma mensagem com `session_log_id`. No chat, aparece com um cartão "Treino B · 18/18 séries · 52 min".

### Critérios de aceite
- [ ] Mensagem enviada aparece no outro aparelho em menos de 2 s, sem recarregar.
- [ ] Um aluno nunca lê conversas de outro aluno, nem de grupos dos quais não é membro (RLS testada).
- [ ] Num grupo só de avisos, o aluno não consegue postar (bloqueado na RLS, não só na tela).
- [ ] O contador de não lidas zera ao abrir a conversa.
- [ ] Aluno removido de um grupo deixa de receber e de ler as novas mensagens.

### Fora do escopo
Áudio, vídeo, chamadas, reações e mensagens agendadas.

---

## 5. Notificações push

### Objetivo
Trazer o aluno de volta ao app na hora certa e avisar o personal do que importa, sem ser invasivo.

### Plataforma
O app é web (Next.js), então usa **Web Push** (padrão aberto, com chaves VAPID):
- Android/Chrome e desktop: funciona no navegador.
- **iPhone: só funciona se o aluno "Adicionar à Tela de Início"** (PWA, iOS 16.4+). Por isso é preciso um tutorial de instalação na primeira vez.
- Requisitos novos: `app/manifest.ts`, service worker `public/sw.js`, ícones e a lib `web-push` no servidor.
- Variáveis: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `SUPABASE_SERVICE_ROLE_KEY`. As duas últimas só no servidor, nunca com `NEXT_PUBLIC_`.
- Se no futuro houver app nativo (Expo/Capacitor), troca-se só o "canal de envio"; as tabelas abaixo continuam iguais.

### Eventos
| Evento | Para quem | Quando | Gatilho |
|---|---|---|---|
| Lembrete de treino | Aluno | Hora escolhida (padrão 07:00), só em dia com treino planejado (feature 1) e ainda não feito | Cron a cada 15 min |
| Ficha nova / fase começou | Aluno | Ficha criada já ativa, ou `start_date` chegou | Na hora (criação) ou cron diário 06:00 |
| Mensagem recebida | Membros da conversa menos o remetente | Insert em `messages` | Na hora |
| Aluno concluiu treino | Personal (opcional, padrão desligado) | Insert em `session_logs` | Na hora |
| Resumo semanal de adesão | Personal | Segunda 08:00: "3 alunos em risco" | Cron semanal |

### Regras
- **Agrupar mensagens:** várias mensagens da mesma conversa em 1 minuto viram uma notificação só ("3 novas mensagens de Ana"). Usar `tag = thread_id` no Web Push.
- **Silêncio:** das 22h às 7h nada é enviado, exceto mensagens, se o usuário permitir. Fuso `America/Sao_Paulo`.
- **Não duplicar:** cada notificação tem uma `dedupe_key` (ex.: `reminder:{student}:{data}`) única.
- **Clique** abre a URL certa: `/treino` (o treino de hoje), `/treino/mensagens/{thread}`, `/painel/alunos/{id}`.
- **Inscrição expirada:** se o envio retornar 404 ou 410, apagar aquela inscrição.
- **Central de notificações dentro do app** (sino): toda notificação também é gravada em `notifications`. Funciona mesmo sem push (iPhone sem PWA, permissão negada).
- **Pedir permissão no momento certo:** nunca ao abrir o app pela primeira vez. Pedir depois do 1º treino concluído ("Quer um lembrete nos dias de treino?") ou na 1ª mensagem.

### Modelo de dados
```sql
create table if not exists public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz not null default now()
);

create table if not exists public.notification_prefs (
  user_id            uuid primary key references auth.users (id) on delete cascade,
  workout_reminder   boolean not null default true,
  reminder_time      time not null default '07:00',
  new_workout        boolean not null default true,
  messages           boolean not null default true,
  student_finished   boolean not null default false,  -- personal
  weekly_digest      boolean not null default true,   -- personal
  quiet_hours        boolean not null default true
);

create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  type        text not null,
  title       text not null,
  body        text,
  url         text,
  dedupe_key  text unique,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index on public.notifications (user_id, created_at desc);
```
- RLS: cada usuário lê e gerencia só as próprias linhas. O envio roda no servidor com a service role.

### Arquitetura de envio
- `lib/notify.ts`: `notify(userId, {type, title, body, url, dedupeKey})` grava em `notifications`, checa as preferências e o horário de silêncio e envia o push para todas as inscrições do usuário.
- **Na hora** (mensagem, ficha nova, treino concluído): Database Webhook do Supabase → rota `app/api/notify/route.ts`, protegida por segredo compartilhado. Assim não depende do cliente ficar online depois do insert.
- **Agendados** (lembrete, início de fase, resumo semanal): `pg_cron` no Supabase chamando a rota, ou Vercel Cron se o deploy for na Vercel. A rota `app/api/cron/reminders` usa `lib/schedule.ts` (feature 1) para saber quem treina hoje.

### Telas
- Tutorial de instalação do PWA no iPhone (detectar iOS sem modo standalone).
- **Aluno:** `/treino/configuracoes` → Notificações (liga/desliga cada tipo e a hora do lembrete).
- **Personal:** a mesma coisa em `/painel/configuracoes`.
- Sino com contador no cabeçalho das duas áreas e lista das últimas 50.

### Critérios de aceite
- [ ] Android: o aluno com treino planejado hoje e ainda não feito recebe o lembrete na hora configurada (±15 min); se já treinou, não recebe.
- [ ] iPhone com o app na Tela de Início recebe o push; sem PWA, a notificação aparece no sino.
- [ ] 5 mensagens em sequência geram 1 notificação agrupada.
- [ ] Nada é enviado às 23h (exceto mensagem, se permitido).
- [ ] Desligar "Lembrete de treino" interrompe o envio já no dia seguinte.
- [ ] Inscrição inválida (410) é apagada automaticamente.

### Fora do escopo
Notificações por e-mail ou WhatsApp, e app nativo nas lojas.

---

## Checklist técnico transversal
- [ ] Todas as tabelas novas com RLS **ativada**, testada com 2 personals e 2 alunos.
- [ ] Atualizar os tipos em `lib/types.ts`.
- [ ] Migrações idempotentes (`if not exists`), seguindo o padrão do `schema.sql`.
- [ ] Atualizar a seção "Como usar" do README a cada fase.
