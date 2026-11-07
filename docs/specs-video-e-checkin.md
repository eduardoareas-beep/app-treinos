# Especificação: vídeo de demonstração (3) e check-in semanal com devolutiva mensal (4)

Itens 3 e 4 da lista de melhorias priorizada para **distribuição direta** (APK + PWA, sem lojas).
Complementa `docs/specs-proximas-features.md` (seções 2 e 3), atualizado ao que o código já tem hoje.

## Ordem e dependências

1. **Vídeo (item 3)**: pequeno, independente, pode ir sozinho.
2. **Check-in (item 4A)** e **devolutiva mensal (item 4B)**: 4B depende de 4A e dos dados que já existem
   (`session_sets`, `assessments`, `lib/progress.ts`, `lib/adherence.ts`).

Premissas da distribuição direta: sem revisão de loja, então não há regra de loja sobre conteúdo gerado por
usuário; o push vem do PWA/Chrome (sem push nativo); o app é o site em produção, então **não precisa de
APK novo** para nenhuma das duas features.

---

## 3. Vídeo de demonstração

### Situação atual (verificada no código)
- `exercise_catalog` tem 459 itens revisados, **nenhum com `video_url`**; a demonstração é um "GIF" feito
  alternando 2 fotos (`ExerciseDemo`, 850 ms).
- O personal já pode **enviar o próprio MP4** (≤ 3 MB, ≤ 10 s) por exercício, para o bucket privado
  `exercise-media`, e `ExerciseDemo` só baixa o vídeo após o toque.
- `ExerciseDemo` já entende MP4 direto e link do YouTube (embed).

O que falta é **vídeo de verdade no catálogo** e tornar **gravar o próprio vídeo** fácil o bastante para o
personal realmente fazer.

### Objetivo
Todo exercício usado numa ficha pode mostrar um vídeo curto de execução correta, sem o personal montar
nada à mão para os exercícios comuns, e com o vídeo próprio dele sempre valendo mais.

### Histórias
- Como aluno, toco em "ver demonstração" e vejo o vídeo do **meu personal**; se ele não gravou, vejo o do
  catálogo; se não houver, vejo as fotos animadas como hoje.
- Como personal, gravo um vídeo pelo celular dentro do app, sem editar fora, e ele passa a valer para todos
  os meus alunos que têm aquele exercício.
- Como personal, vejo no catálogo quais exercícios ainda estão sem vídeo e priorizo os que mais uso.

### Regras
- **Ordem de exibição** (uma função só, `pickDemoMedia`): vídeo do personal (`exercises.media_url`) →
  vídeo do catálogo (`exercise_catalog.video_url`) → fotos do catálogo → nada. O vídeo do personal vale
  para **todos** os alunos dele; não é por aluno.
- **Vídeo do catálogo = link curado, não arquivo nosso.** Para os ~100 exercícios mais usados, um link do
  YouTube (embed, `youtube-nocookie.com`) revisado por nós, gravado em `video_url` com `video_source` e
  `video_license`. Motivo: evita hospedar e redistribuir vídeo de terceiros, e o embed é permitido pelos
  termos do YouTube. Risco: o dono pode apagar o vídeo (ver "verificação de links").
- **Só entra link com licença clara** (Creative Commons/próprio/autorizado por escrito). Sem licença
  documentada, o campo fica vazio e vale a foto. Nada de raspar vídeos em massa.
- **Gravar no app:** botão "Gravar vídeo" (`<input type="file" accept="video/*" capture="environment">`)
  na tela do exercício. O app **comprime no aparelho** (reencode para H.264, 480p, ≤ 10 s, alvo 1–2 MB)
  antes de enviar; hoje a validação rejeita arquivo grande, e o personal não consegue reduzir sozinho.
  Quando o navegador não suportar recompressão (iOS antigo), mostra o limite e pede um arquivo menor.
- **Corte:** se o vídeo passar de 10 s, o app oferece cortar o início e o fim (sliders) em vez de recusar.
- **Rede:** nunca baixa vídeo sem toque (já é assim). O MP4 do personal usa URL assinada de curta duração,
  gerada ao tocar, não ao listar a ficha.
- **Offline:** não entra no cache da ficha (peso). A foto continua entrando.
- **Verificação de links:** o cron diário testa 1/7 dos `video_url` do catálogo por dia (HEAD/oEmbed). Link
  quebrado vira `video_url = null` e entra na fila de revisão (`exercise_reports`, motivo `link_quebrado`).
- **Painel de cobertura:** em `/painel/exercicios`, filtro "Sem vídeo" e contador "N de M exercícios das
  suas fichas têm vídeo".

### Dados
```sql
alter table public.exercise_catalog
  add column if not exists video_source  text,            -- ex.: 'youtube:<id>' ou 'proprio'
  add column if not exists video_license text,            -- obrigatório quando video_url não é nulo
  add column if not exists video_checked_at timestamptz;
alter table public.exercise_catalog
  add constraint exercise_catalog_video_license_chk
  check (video_url is null or (video_source is not null and video_license is not null)) not valid;
alter table public.exercise_reports
  add column if not exists reason text;                   -- 'errado' | 'link_quebrado' | ...
```
`workout_items` já guarda mídia desnormalizada: o item passa a guardar também `video_url` do catálogo no
momento de usar, e o aluno continua lendo só o item (sem mudança de RLS).

### Telas
- **Exercício do personal:** "Gravar vídeo", "Escolher da galeria", pré-visualização, "Cortar", "Remover".
- **`ExerciseDemo`:** sem mudança de interface (`image`, `image2`, `video`); só a ordem de escolha.
- **`/painel/exercicios`:** filtro "Sem vídeo", contador de cobertura.

### Critérios de aceite
- [ ] Aluno vê o vídeo do personal quando existe; senão o do catálogo; senão as fotos (3 casos testados).
- [ ] Vídeo gravado de 40 s em celular fica ≤ 3 MB e ≤ 10 s depois do corte/compressão; nenhum vídeo é
      baixado antes do toque, em wifi ou 4G.
- [ ] Item do catálogo com `video_url` sem `video_license` não é publicado (constraint + `validateCatalogRow`).
- [ ] Link do YouTube apagado some da tela do aluno em até 7 dias, sem erro visível (cai para a foto).
- [ ] Vídeo do personal A não aparece para alunos do personal B (RLS do bucket e da URL assinada).
- [ ] ≥ 100 exercícios do catálogo com vídeo licenciado antes de divulgar a feature.

### Fora do escopo
Gravar vídeos nossos para o catálogo, legenda/narração, vídeo por aluno (feedback de técnica, item
separado), hospedagem em CDN de vídeo (Mux/Cloudflare Stream), cardio e alongamento.

### Decisões em aberto
1. **Origem dos ~100 vídeos do catálogo:** curadoria de links CC/autorizados (proposto) vs. contratar um
   pacote licenciado (custo, mas hospedável e sem link quebrado) vs. depender só do vídeo do personal.
2. **Compressão no aparelho:** `MediaRecorder`/WebCodecs funciona bem no Chrome/Android; no Safari iOS é
   mais limitado. Aceitar "personal grava pelo Android/computador" no iOS ou comprimir no servidor?
3. **Limite de armazenamento por personal** (ex.: 200 vídeos) para controlar custo do bucket.

---

## 4. Check-in semanal e devolutiva mensal

A seção 2 de `docs/specs-proximas-features.md` define o produto. Nada disso está implementado ainda (não
existe `checkin` no código nem no `schema.sql`). Esta versão **fecha as decisões em aberto, corta o que
pode esperar e liga ao que já existe**.

### Objetivo
Dar ao personal uma rotina leve de contato e uma prova mensal de valor. O aluno responde em ~1 minuto por
semana; no fim do mês, recebe um resumo do que evoluiu. Sustenta a retenção e justifica a mensalidade.

### Decisões (fecham as "em aberto" da seção 2)
1. **Texto da devolutiva:** a IA **sugere** um parágrafo a partir dos números, o personal edita e libera.
   Desligável por personal. Usa o limite de `ai_usage` (hoje 30/24 h; **a devolutiva em lote não pode
   consumir esse limite**: ganha `feature = 'monthly_report'` com cota própria, ex.: 1 por aluno por mês).
2. **Canal:** só app + link/imagem para compartilhar. WhatsApp/e-mail ficam para depois.
3. **Escopo do MVP** (4A): perguntas fixas por modelo, **um** modelo padrão editável, agenda por aluno.
   Fica **fora** do MVP: formulário por grupo de alunos, perguntas condicionais, múltiplos modelos por aluno.

### Fase 4A: check-in semanal

**Histórias**
- Como personal, ativo o check-in para meus alunos (todos ou alguns) num dia da semana e recebo a fila de
  respostas, com quem não respondeu.
- Como aluno, recebo "Hora do check-in", respondo em 1 minuto e vejo a resposta do personal.
- Como personal, vejo sinais de alerta (dor alta, sono baixo, sumiço) sem precisar abrir cada resposta.

**Regras**
- **Modelo padrão** "Como foi sua semana?", copiável e editável: `peso` (número, opcional), `energia`,
  `sono`, `humor` (escala 1–5), `dor` (escala 1–5 + texto se ≥ 3), `seguiu o plano?` (sim/parcial/não) e
  `comentário` (texto). Fotos ficam como pergunta **opcional** (`foto`), desligada no modelo padrão.
- **Tipos de pergunta:** `numero`, `escala`, `sim_nao`, `texto`, `foto`. Cada pergunta tem `id` estável (a
  resposta guarda por `id`, então editar o texto do modelo não quebra o histórico).
- **Agenda:** dia da semana e horário por aluno (padrão domingo 18h, fuso de Brasília). O lembrete é
  **push + sino**, uma vez, e some ao responder. Sem atribuição, o aluno não recebe.
- **Uma resposta por semana** (`unique (student_id, week_start)`, semana começando na segunda). Responder de
  novo atualiza a mesma linha. Pode ficar `rascunho`. Responder até **quarta** ainda conta para a semana
  anterior; depois disso a semana vira "sem resposta".
- **Não bloqueia nada.** Não responder só vira dado de adesão.
- **Peso:** a pergunta `peso` grava em `assessments` (upsert da avaliação do dia, só o campo `weight`)
  quando o aluno marca "salvar na minha evolução" (ligado por padrão). Alimenta os gráficos existentes.
- **Fotos:** vão para `progress-photos`, mesmas regras de acesso, e para `assessments.photos` quando o aluno
  marcar. Pergunta de foto nunca é obrigatória.
- **Resposta do personal:** comentário único por check-in (`coach_reply`), vira notificação ao aluno.
  Resposta rápida por modelos de frase ("Ótima semana!", "Vamos ajustar a carga?").
- **Sinais de alerta** (destacados, **nunca diagnóstico**; texto da tela deixa isso claro):
  - dor ≥ 4 de 5 numa resposta;
  - sono ≤ 2 em duas semanas seguidas;
  - humor em queda por 3 semanas;
  - 2 semanas sem responder.
  Entram em `lib/churn.ts` como novos pesos (`checkinMissed2`, `painHigh`) e são **mostrados na fila**,
  não só somados no score. Dor alta sugere que o personal **converse com o aluno**; o app não orienta
  conduta médica.
- **Dado sensível:** dor e saúde são dados pessoais sensíveis (LGPD). Só o personal dono e o próprio aluno
  leem; some no desvincular o aluno (`unlink_student`) conforme a regra que já vale para as avaliações.

**Dados**
```sql
create table if not exists public.checkin_forms (
  id uuid primary key default gen_random_uuid(),
  personal_id uuid not null references public.profiles (id) on delete cascade,
  name text not null,
  questions jsonb not null default '[]',          -- [{id, type, label, required, save_to?: 'weight'}]
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.checkin_assignments (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.checkin_forms (id) on delete cascade,
  student_id uuid not null references public.students (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  remind_at time not null default '18:00',
  active boolean not null default true,
  unique (student_id)                              -- MVP: um modelo ativo por aluno
);
create table if not exists public.checkin_responses (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  personal_id uuid not null references public.profiles (id) on delete cascade,
  form_id uuid references public.checkin_forms (id) on delete set null,
  week_start date not null,
  answers jsonb not null default '{}',             -- {question_id: valor}
  photos text[] not null default '{}',
  status text not null default 'rascunho' check (status in ('rascunho', 'enviado', 'respondido')),
  coach_reply text,
  replied_at timestamptz,
  submitted_at timestamptz,
  unique (student_id, week_start)
);
create index if not exists checkin_responses_personal_idx
  on public.checkin_responses (personal_id, week_start desc);
```
RLS: personal dono em tudo; aluno lê e grava só as próprias respostas e não altera `coach_reply`.
Preferência nova em `notification_prefs`: `checkin_reminder boolean default true` (aluno) e
`checkin_received boolean default true` (personal). Tipos novos de notificação: `checkin_reminder`,
`checkin_reply`, `checkin_received`.

**Rotas e jobs**
- Cron diário já existente (`/api/cron/daily`, 10:00 UTC = 7h) **não** serve para "18h de domingo". Opções:
  (a) adicionar um 2º agendamento no `vercel.json` a cada hora em ponto e filtrar por `weekday`/`remind_at`
  no servidor; (b) mandar às 7h do dia escolhido. **Proposto (b) no MVP** (zero infra nova, e plano free
  da Vercel limita crons); horário personalizado vira melhoria.
- `POST /api/checkin/[weekStart]` (aluno salva/envia), `POST /api/checkin/[id]/reply` (personal).

**Telas**
- Personal: `/painel/checkins` (fila: pendentes, respondidos, sem resposta; filtro por alerta), editor do
  modelo em Configurações, aba **Check-ins** no aluno (histórico + gráfico das respostas numéricas).
- Aluno: `/treino/checkin`, card "Hora do check-in" na tela inicial, histórico das próprias respostas.

**Critérios de aceite**
- [ ] Lembrete chega uma vez, no dia do aluno, e some ao responder.
- [ ] Responder duas vezes na semana atualiza a mesma linha; responder na quarta conta para a semana anterior.
- [ ] Pergunta `peso` cria/atualiza a avaliação do dia só quando o aluno marca; nunca duplica.
- [ ] Editar o texto de uma pergunta não perde as respostas antigas (resposta por `id`).
- [ ] Aluno não lê check-in de outro aluno nem altera `coach_reply` (RLS testada com 2 alunos e 2 personais).
- [ ] Dor ≥ 4 aparece destacada na fila com texto de "converse com o aluno", sem recomendação clínica.
- [ ] `lib/churn.ts` ganha testes para os novos sinais, sem mudar a pontuação de quem não usa check-in.

### Fase 4B: devolutiva mensal

**Regras**
- **Geração no servidor** no dia 1 (cron diário, só roda se `day = 1`), para cada aluno **ativo** com ficha
  no mês. Calcula e **congela** os números em `metrics` (jsonb), para a página não mudar depois:
  - treinos feitos vs planejados e adesão (reaproveita `lib/adherence.ts`);
  - **cargas que subiram**: melhor carga por exercício vs. mês anterior (reaproveita `lib/progress.ts`);
  - recordes novos e sequência de semanas;
  - peso e medidas (primeira e última avaliação do mês);
  - média dos check-ins (energia, sono, humor) e quantos respondeu;
  - primeira e última foto do mês, **só se existirem** e **só no app** (nunca na imagem compartilhada por
    padrão).
- **Mês sem treino:** gera o relatório com "mês sem treinos registrados" e tom neutro, sem gráfico vazio;
  o personal decide se libera.
- **Texto:** o app monta um parágrafo sugerido (IA opcional, cota própria) a partir de `metrics`; o personal
  edita e escreve o recado final. **Nada vai ao aluno sem `liberado`.** Passados 3 dias sem liberar, o
  painel lembra o personal; o app **não** envia sozinho.
- **Liberar em lote:** tela de rascunhos do mês com pré-visualização e "liberar todos".
- **Formato:** `/treino/meu-mes/[YYYY-MM]` no app e uma imagem 1080×1350 para compartilhar, gerada no
  servidor (`next/og`), com nome do personal. Reaproveita o estilo `data-tema="papel"` da ficha impressa.
- **Privacidade:** só dados do próprio aluno. Na imagem, **foto e peso desligados por padrão**; o aluno
  escolhe incluir antes de gerar.
- **Números conferíveis:** cada métrica guarda a origem (ex.: ids de `session_sets`) para o personal
  auditar um número duvidoso na tela de edição.

**Dados**
```sql
create table if not exists public.monthly_reports (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id) on delete cascade,
  personal_id uuid not null references public.profiles (id) on delete cascade,
  month date not null,                              -- primeiro dia do mês
  metrics jsonb not null,
  suggested_note text,
  coach_note text,
  status text not null default 'rascunho' check (status in ('rascunho', 'liberado')),
  released_at timestamptz,
  unique (student_id, month)
);
```
RLS: personal dono em tudo; aluno lê **só** `status = 'liberado'`. Tipo novo de notificação:
`monthly_report` ("Seu mês de {mês} está pronto").

**Telas**
- Personal: **Devolutivas** (rascunhos do mês, editar texto, auditar números, liberar em lote).
- Aluno: `/treino/meu-mes` (lista) e `/treino/meu-mes/[YYYY-MM]` (relatório + "compartilhar imagem").

**Critérios de aceite**
- [ ] Relatório nasce `rascunho` e **não** aparece ao aluno até `liberado` (RLS testada).
- [ ] Números batem com `session_sets` e `assessments` num conjunto de exemplo, inclusive mês sem treino e
      aluno que entrou no meio do mês.
- [ ] Rodar o cron duas vezes no dia 1 não duplica nem sobrescreve rascunho já editado.
- [ ] Gerar para 200 alunos não estoura o tempo da função (processa em lotes, retoma de onde parou).
- [ ] Imagem compartilhada não inclui foto nem peso sem o aluno marcar.
- [ ] Sugestão de texto desligada = nenhuma chamada de IA e a tela continua funcionando só com números.

### Fora do escopo (4A e 4B)
Formulários condicionais, vários modelos por aluno, análise de fotos por IA, check-in diário, envio por
WhatsApp/e-mail, assinatura digital, qualquer recomendação clínica ou nutricional.

### Decisões em aberto
1. **Horário do lembrete:** 7h do dia escolhido (proposto, sem infra nova) ou hora exata (exige cron por
   hora, que o plano atual da Vercel pode não permitir).
2. **Prazo da semana:** aceitar resposta até quarta para a semana anterior (proposto) ou só dentro da semana?
3. **Quem entra na devolutiva:** todos os alunos ativos (proposto) ou só quem tem check-in ligado?
4. **Retenção dos dados sensíveis** (dor, fotos): por quanto tempo guardar depois do aluno ser desvinculado?
   Proposto: seguir a regra atual de `unlink_student` e confirmar com o jurídico.
