# Especificação: próximas 6 features (itens 1, 2, 3, 4, 6 e 7 do levantamento)

Origem: [levantamento-mercado-e-melhorias.md](levantamento-mercado-e-melhorias.md), seção 4.
Cada seção traz: objetivo, histórias, regras, dados, telas, critérios de aceite, fora do escopo e
decisões em aberto. SQL vai para `supabase/schema.sql` (idempotente, como o resto do arquivo).

Base atual usada aqui: `students` (com `invite_code` de 6 caracteres e função `claim_student`),
`payments` (manual: `paid`, `due_date`), `assessments` (com `photos`), `anamneses`, `exercises`
(**uma cópia por personal**, `personal_id`), `notifications`/`push_subscriptions`/`notification_prefs`,
`threads`/`messages` (chat), `session_logs`/`session_sets`, `lib/churn.ts`, cron diário
(`/api/cron/daily`, 10h UTC), helpers de RLS `my_student_ids()` e `is_my_personal(p)`.

## Ordem e dependências

| Fase | Item | Depende de | Observação |
|---|---|---|---|
| A | 1. Cobrança e inadimplência | spec existente do Asaas | Independente. Maior efeito em receita |
| A | 4. Onboarding, importar alunos, convite por link | — | Independente. Pode andar junto com o 1 |
| A | 3. Biblioteca de exercícios maior | — | Conteúdo + migração; pouco risco |
| B | 2. Check-in semanal e devolutiva mensal | push (existe) | Alimenta a retenção |
| C | 6. Hábitos e diário alimentar | 2 (reaproveita o formato de check-in) | Ver alerta legal na seção 6 |
| C | 7. Automações | 1, 2 e 6 (são os gatilhos) | Por último: precisa de eventos para disparar |

---

## 1. Cobrança integrada e inadimplência

A mecânica de Pix/cartão pelo Asaas **já está especificada** em
[specs-welltrainer-alta.md](specs-welltrainer-alta.md), seção 1 (conta própria do personal, chave
criptografada, webhook idempotente, `subscriptions`, status). **Esta seção não repete aquilo.** Ela
define o que falta para a cobrança resolver a dor de verdade: o personal não cobrar na mão.

### Objetivo
Do cadastro do aluno até o dinheiro na conta, sem planilha: mensalidade recorrente, lembretes
automáticos antes e depois do vencimento, painel de quem deve, e uma regra clara de o que acontece
quando o aluno atrasa.

### Histórias
- Como personal **sem** conta no Asaas, crio uma mensalidade recorrente e o app gera a cobrança de
  todo mês (registro manual), me lembra de cobrar e eu dou baixa com um toque.
- Como personal, vejo "A receber este mês", "Recebido", "Em atraso" e quem está devendo, com o botão
  **Cobrar no WhatsApp** (mensagem pronta com o link).
- Como aluno, recebo aviso 3 dias antes, no dia e 1, 3 e 7 dias depois do vencimento.
- Como personal, defino o que acontece com o aluno em atraso: só avisar, ou bloquear a execução do
  treino depois de N dias.
- Como aluno, vejo meu histórico de pagamentos e baixo o recibo.
- Como personal, vejo o faturamento por mês e a taxa de inadimplência.

### Regras
- **Mensalidade recorrente manual** (sem Asaas): `subscriptions` com `provider = 'manual'`. O cron
  diário cria a cobrança do mês quando faltam 5 dias para o vencimento. É a porta de entrada: mesmo
  sem integrar, o personal já para de digitar cobrança.
- **Com Asaas:** vale o fluxo da spec existente. Pix e cartão no mesmo link (`billingType UNDEFINED`).
- **Régua de lembrete** (cron diário, usa `notifications` com `dedupe_key = pagamento:tipo`):

  | Quando | Para quem | Texto |
  |---|---|---|
  | D-3 | aluno | "Sua mensalidade vence em 3 dias" |
  | D0 | aluno | "Sua mensalidade vence hoje" + link |
  | D+1, D+3, D+7 | aluno | "Mensalidade em atraso" + link |
  | D+1 | personal | "Ana está em atraso (R$ 250)" |
  | pagamento | personal | "Ana pagou R$ 250" |

  O personal liga/desliga cada lembrete e pode editar o texto. Nunca mais de 1 push por aluno por
  dia (respeita `quiet_hours`).
- **Política de atraso** por personal (`billing_policy`): `avisar` (padrão) ou `bloquear_apos_N_dias`
  (N de 3 a 30). Bloqueio é **suave**: o aluno abre o app, vê o aviso e o botão Pagar, mas o treino do
  dia fica travado; o histórico continua visível. O personal pode **liberar** um aluno específico
  (cortesia) com um toque. Pagar destrava na hora (webhook).
- **Nunca apagar o histórico** do aluno por inadimplência.
- **Recibo:** página `/treino/pagamentos/[id]/recibo` (imprimível/PDF) com dados do personal,
  aluno, valor, data e forma. Não é nota fiscal.
- **Multa e juros** (decisão em aberto da spec original): configuráveis no Asaas por conta; o app
  só mostra o valor atualizado que o Asaas devolve.
- **Relatórios:** faturamento por mês, a receber, em atraso e taxa de inadimplência (atrasado ÷ cobrado),
  exportável em CSV.
- **Pacotes e planos:** mensal, trimestral, semestral (`cycle` do Asaas) e "sessão avulsa".

### Dados (além da spec original)
```sql
alter table public.subscriptions add column if not exists provider text not null default 'manual'
  check (provider in ('manual', 'asaas'));
alter table public.subscriptions add column if not exists cycle text not null default 'MONTHLY'
  check (cycle in ('MONTHLY', 'QUARTERLY', 'SEMIANNUALLY'));

create table if not exists public.billing_settings (
  personal_id       uuid primary key references public.profiles (id) on delete cascade,
  policy            text not null default 'avisar' check (policy in ('avisar', 'bloquear')),
  block_after_days  smallint not null default 7 check (block_after_days between 3 and 30),
  reminders         jsonb not null default
    '{"d_minus_3":true,"d0":true,"d_plus_1":true,"d_plus_3":true,"d_plus_7":true}',
  pix_key_manual    text   -- para quem cobra por Pix "copia e cola" fora do Asaas
);
alter table public.students add column if not exists billing_waived_until date; -- cortesia
```
RLS: `billing_settings` só do personal dono. O aluno lê apenas o necessário via função
`my_billing_status()` (`ok` / `atrasado` / `bloqueado`), sem ver a política inteira.

### Telas
- **Financeiro:** cards (A receber, Recebido, Em atraso, Inadimplência %), lista de devedores com
  **Cobrar no WhatsApp**, filtro por status, botão "Nova mensalidade" (manual ou Asaas).
- **Configurações → Cobrança:** conectar Asaas, política de atraso, régua e textos.
- **Perfil do aluno:** card Mensalidade (valor, vencimento, status, cortesia).
- **Aluno `/treino/pagamentos`:** próximas cobranças, botão Pagar, recibos. Se bloqueado: faixa no
  topo e na tela do treino do dia.

### Critérios de aceite
- [ ] Mensalidade manual gera a cobrança do mês sozinha, sem duplicar se o cron rodar duas vezes.
- [ ] A régua envia no máximo um push por aluno por dia e respeita o horário de silêncio.
- [ ] Política `bloquear`: aluno com atraso > N dias não inicia o treino; ao pagar (sandbox) destrava em até 1 min.
- [ ] Cortesia libera um aluno específico e some quando a data passa.
- [ ] Taxa de inadimplência e faturamento batem com a soma das cobranças (teste com dados de exemplo).
- [ ] O aluno só vê as próprias cobranças e recibos (RLS testada).
- [ ] Todos os critérios da spec original continuam valendo.

### Fora do escopo
Nota fiscal, boleto, parcelamento, Pix Automático, subcontas/split, cobrança do plano do próprio app.

### Decisões em aberto
1. **Bloqueio de treino por atraso:** ligar como opção (proposto, padrão `avisar`) ou não oferecer? Há
   risco de reclamação do aluno e de segurança (treino parado).
2. **Quem paga a taxa do Asaas:** o personal (proposto) ou repassar ao aluno?
3. Reconferir na documentação do Asaas as URLs, o header de autenticação e os eventos no momento de
   implementar (a spec original já avisa).

---

## 2. Check-in semanal e devolutiva mensal

### Objetivo
Criar uma rotina leve de contato: o aluno responde um check-in curto toda semana e, no fim do mês,
recebe uma devolutiva com o que evoluiu. Sustenta a retenção e justifica a mensalidade.

### Histórias
- Como personal, monto um formulário de check-in (peso, humor, sono, dor, fotos, texto) e aplico a
  todos os alunos ou só a alguns, em um dia da semana.
- Como aluno, recebo o lembrete "Hora do check-in", respondo em 1 minuto e vejo a resposta do personal.
- Como personal, vejo quem respondeu, quem não respondeu, e respondo com um comentário.
- Como personal, no dia 1 recebo a devolutiva mensal de cada aluno **pronta como rascunho**, ajusto o
  texto e libero.
- Como aluno, abro "Meu mês": treinos feitos, cargas que subiram, medidas, fotos antes/depois e o
  recado do personal. Posso compartilhar a imagem.

### Check-in
- **Modelo** (`checkin_forms`): lista de perguntas, cada uma com tipo: `numero` (peso, cintura),
  `escala` (1 a 5: humor, sono, energia, dor), `sim_nao`, `texto`, `foto`. Já vem um modelo padrão
  ("Como foi sua semana?"); o personal pode copiar e editar.
- **Agenda:** dia da semana e horário do lembrete (padrão: domingo, 18h), por aluno ou grupo. Sem
  atribuição = o aluno não recebe.
- **Resposta** (`checkin_responses`): uma por semana por aluno. Pode ficar `rascunho` e ser enviada
  depois. Não responder não bloqueia nada; vira dado de adesão.
- **Peso e medidas** respondidos podem ser **gravados nas avaliações** (opcional, ligado por padrão
  para a pergunta "peso"), alimentando os gráficos que já existem.
- **Fotos** vão para o mesmo bucket das fotos de progresso, com as mesmas regras de acesso.
- **Fila do personal:** `/painel/checkins` lista pendentes, respondidos e sem resposta, com filtros.
  Comentário do personal vira notificação para o aluno.
- **Sinais de alerta** (destacados, nunca diagnóstico): dor ≥ 4 de 5, sono ≤ 2 por duas semanas,
  humor em queda, 2 semanas sem responder. Entram no score de churn (`lib/churn.ts`).

### Devolutiva mensal
- **Gerada pelo servidor** no dia 1 (cron) para cada aluno ativo, com os dados do mês anterior:
  treinos feitos vs planejados, adesão, **cargas que subiram** (melhor carga por exercício contra o
  mês anterior), novos recordes, sequência de semanas, mudanças de peso e medidas, média dos
  check-ins e fotos (primeira e última do mês).
- **Texto do personal:** o app sugere um parágrafo (com Claude, a partir dos números; o personal
  edita) e o personal escreve o recado final. **Nada é enviado ao aluno sem o personal liberar**; se
  ele não liberar em 3 dias, o painel lembra, não envia sozinho.
- **Formato:** página `/treino/meu-mes/[YYYY-MM]` no app e imagem/PDF para compartilhar, com o nome e
  a marca do personal. Reaproveita o estilo da ficha impressa (papel branco, `data-tema="papel"`).
- **Privacidade:** a devolutiva só mostra dados do próprio aluno. A imagem de compartilhamento deixa
  o aluno escolher se inclui fotos e peso (por padrão **não** inclui).

### Dados
```sql
create table if not exists public.checkin_forms (
  id           uuid primary key default gen_random_uuid(),
  personal_id  uuid not null references public.profiles (id) on delete cascade,
  name         text not null,
  questions    jsonb not null default '[]',  -- [{id, type, label, required}]
  created_at   timestamptz not null default now()
);
create table if not exists public.checkin_assignments (
  id          uuid primary key default gen_random_uuid(),
  form_id     uuid not null references public.checkin_forms (id) on delete cascade,
  student_id  uuid not null references public.students (id) on delete cascade,
  weekday     smallint not null check (weekday between 0 and 6),
  remind_at   time not null default '18:00',
  active      boolean not null default true,
  unique (form_id, student_id)
);
create table if not exists public.checkin_responses (
  id           uuid primary key default gen_random_uuid(),
  student_id   uuid not null references public.students (id) on delete cascade,
  personal_id  uuid not null references public.profiles (id) on delete cascade,
  form_id      uuid references public.checkin_forms (id) on delete set null,
  week_start   date not null,
  answers      jsonb not null default '{}',
  photos       text[] not null default '{}',
  status       text not null default 'enviado' check (status in ('rascunho', 'enviado', 'respondido')),
  coach_reply  text,
  replied_at   timestamptz,
  submitted_at timestamptz,
  unique (student_id, week_start)
);
create table if not exists public.monthly_reports (
  id           uuid primary key default gen_random_uuid(),
  student_id   uuid not null references public.students (id) on delete cascade,
  personal_id  uuid not null references public.profiles (id) on delete cascade,
  month        date not null,                -- primeiro dia do mês
  metrics      jsonb not null,               -- números calculados, congelados na geração
  coach_note   text,
  status       text not null default 'rascunho' check (status in ('rascunho', 'liberado')),
  released_at  timestamptz,
  unique (student_id, month)
);
```
RLS: personal dono em tudo; aluno lê/escreve as próprias respostas e lê só relatórios `liberado`.

### Telas
- Personal: `/painel/checkins` (fila), editor de formulário em Configurações, aba **Check-ins** no
  aluno com histórico e gráfico das respostas numéricas, **Devolutivas** (rascunhos do mês, editar,
  liberar em lote).
- Aluno: `/treino/checkin` (formulário), card "Hora do check-in" na tela inicial, `/treino/meu-mes`.

### Critérios de aceite
- [ ] Lembrete chega no dia e horário do aluno, uma vez, e some ao responder.
- [ ] Responder duas vezes na mesma semana atualiza a mesma resposta (sem duplicar).
- [ ] Pergunta "peso" cria/atualiza a avaliação do dia quando a opção está ligada.
- [ ] Devolutiva do mês é gerada como `rascunho` e **não** aparece ao aluno até `liberado`.
- [ ] Números da devolutiva batem com `session_sets` (teste com dados de exemplo, incluindo mês sem treino).
- [ ] Aluno não vê respostas nem relatórios de outro aluno (RLS testada).
- [ ] Imagem compartilhada não inclui foto/peso sem o aluno marcar.

### Fora do escopo
Formulários condicionais, análise por IA das fotos, assinatura digital, check-in diário.

### Decisões em aberto
1. Usar a IA para sugerir o texto da devolutiva (custo por aluno por mês) ou só os números? Proposto:
   IA opcional, desligável, usando o limite de `ai_usage`.
2. Devolutiva por e-mail/WhatsApp além do app? Proposto: só app + link/imagem para compartilhar.

---

## 3. Biblioteca de exercícios maior, com vídeo

### Objetivo
O personal novo abre o app e já tem centenas de exercícios em português, com imagem e (quando houver)
vídeo, sem cadastrar nada. Hoje são ~75 no seed e 49 pastas de imagem.

### Situação atual (e o problema de estrutura)
`exercises` é **por personal** (`personal_id`): "Carregar biblioteca" copia o seed para a conta de cada
um. Uma biblioteca grande copiada para cada personal infla o banco e impede corrigir um exercício para
todos. A solução é separar **catálogo global (somente leitura)** de **exercícios próprios do personal**.

### Regras
- **Catálogo global** (`exercise_catalog`): nome em português, nomes alternativos (apelidos usados no
  Brasil, ex.: "puxada alta", "pulley"), grupo muscular principal e secundários, equipamento, nível,
  mecânica (composto/isolado), instruções, imagens e vídeo, `source` e `license`.
- **Exercícios do personal** (`exercises`, como hoje) continuam existindo para os que ele cria e para
  as **personalizações** de um item do catálogo (`catalog_id` preenchido: pode trocar nome, instruções
  e mídia sem afetar os outros).
- **Usar o catálogo sem copiar:** `workout_items` passa a aceitar `catalog_id` além de `exercise_id`;
  na primeira edição o app cria a personalização. Fichas e templates antigos continuam funcionando.
- **Busca:** por nome e apelido (sem acento, `pg_trgm`), com filtros de grupo, equipamento e nível.
  Resultado em < 300 ms para 1.500 itens.
- **Origem do conteúdo** (decisão de licenciamento, ver abaixo):
  1. **Base aberta** de exercícios (ex.: `free-exercise-db`, domínio público, ~800 itens com imagens)
     traduzida e revisada, que é de onde já vêm as imagens atuais.
  2. **Vídeo:** o personal envia o próprio vídeo para um exercício (já existe `media_url`), com limite
     de tamanho e compressão; opcionalmente um pacote licenciado de vídeos depois.
- **Tradução e padronização** com Claude em lote (nome, apelidos, instruções), **revisada por
  amostragem** antes de publicar; nada vai ao catálogo sem revisão marcada (`reviewed = true`).
- **Mídia:** imagens com miniatura de 160 px (já feito), vídeo em MP4 curto (≤ 10 s, ≤ 3 MB),
  carregamento sob demanda. Fora de wifi, o app mostra a imagem e não baixa o vídeo sem toque.
- **Offline:** o que está na ficha do aluno continua entrando no cache atual; o catálogo inteiro não.
- **Qualidade:** denúncia "exercício errado" pelo personal, que vai para uma fila de revisão.

### Dados
```sql
create extension if not exists pg_trgm;
create table if not exists public.exercise_catalog (
  id             uuid primary key default gen_random_uuid(),
  name           text not null,
  aliases        text[] not null default '{}',
  muscle_group   text not null,
  secondary      text[] not null default '{}',
  equipment      text,
  level          text check (level in ('iniciante', 'intermediario', 'avancado')),
  mechanic       text check (mechanic in ('composto', 'isolado')),
  instructions   text,
  images         text[] not null default '{}',
  video_url      text,
  source         text not null,
  license        text not null,
  reviewed       boolean not null default false,
  created_at     timestamptz not null default now()
);
create index if not exists exercise_catalog_search_idx
  on public.exercise_catalog using gin ((name || ' ' || array_to_string(aliases, ' ')) gin_trgm_ops);
alter table public.exercise_catalog enable row level security;
-- leitura para qualquer usuário logado; escrita só pelo servidor (service role)
alter table public.exercises add column if not exists catalog_id uuid references public.exercise_catalog (id);
alter table public.workout_items add column if not exists catalog_id uuid references public.exercise_catalog (id);
```

### Telas
- **Biblioteca (`/painel/exercicios`):** abas **Catálogo** e **Meus**, busca com filtros, "Usar na
  ficha", "Personalizar", "Enviar meu vídeo". Seletor de exercício da ficha busca nos dois.
- **Aluno:** mesmo `ExerciseDemo`, agora com vídeo quando existir.

### Critérios de aceite
- [ ] Catálogo com ≥ 400 exercícios revisados, todos com nome em português, grupo e instruções.
- [ ] Busca por apelido ("pulley") acha "Puxada frontal"; sem acento e com erro de digitação leve.
- [ ] Ficha antiga (com `exercise_id`) abre igual; ficha nova com `catalog_id` abre para o aluno.
- [ ] Personalizar um item não altera o de outro personal.
- [ ] Banco não cresce por personal ao "usar" o catálogo (nenhuma cópia criada sem personalizar).
- [ ] Todo item tem `source` e `license` preenchidos.
- [ ] Vídeo só carrega após toque em conexão móvel; tela não trava em rede lenta.

### Fora do escopo
Vídeos gravados por nós, biblioteca de aquecimento/alongamento (fase 2), cardio com GPS.

### Decisões em aberto
1. **Licença:** confirmar a licença de cada fonte antes de publicar (a base aberta é de domínio
   público, mas imagens de terceiros podem não ser). Proposto: começar só pelo que tem licença clara.
2. Contratar um pacote licenciado de vídeo (custo) ou depender do vídeo do próprio personal?
3. Migrar os exercícios que o personal já carregou do seed para `catalog_id` automaticamente
   (por nome) ou deixar como estão? Proposto: migrar os que casam 1:1 e avisar.

---

## 4. Onboarding, importar alunos e convite por link

### Objetivo
Um personal novo chega, em menos de 10 minutos tem o primeiro aluno convidado e a primeira ficha
montada, e quem já tem alunos em planilha ou em outro app os traz de uma vez.

### Onboarding do personal
- **Checklist** no início do painel, derivado dos dados (não precisa de tabela): ① cadastrar um
  aluno, ② montar uma ficha (ou gerar com IA), ③ convidar o aluno, ④ ver o primeiro treino
  concluído, ⑤ configurar notificações. Cada item com botão direto. Some quando completo ou dispensado
  (`profiles.onboarding_dismissed_at`).
- **Estados vazios com ação:** "Nenhum aluno ainda → Cadastrar aluno / Importar planilha".
- **Ficha de exemplo** opcional, criada com um clique, para o personal ver como o aluno enxerga.
- **Ajuda curta** nas telas de ficha e de avaliação (dica de uma linha, dispensável).

### Convite por link
- Hoje o aluno recebe um código de 6 caracteres e digita no cadastro. Passa a existir o **link**
  `https://<app>/convite/<token>`:
  - abre uma página com o nome do personal e do aluno ("Carla convidou você para o Treino");
  - se o aluno já tem conta, vincula; se não, vai ao cadastro com **e-mail e nome pré-preenchidos** e
    já vincula ao concluir;
  - botão **Enviar no WhatsApp** (`https://wa.me/<telefone>?text=…`, texto editável) e **QR code**.
- **Segurança:** o código de 6 caracteres é curto demais para ficar exposto em um link. O token do
  link é **aleatório de 16+ caracteres**, de uso único, com **validade (14 dias)** e pode ser
  **reenviado/revogado**. O `claim_student` por código continua, com **limite de tentativas** por
  usuário e por IP (tentativas erradas bloqueiam por 15 min).
- Aluno com e-mail diferente do cadastrado: permitido (o link é a prova), mas o personal vê quem
  vinculou e pode desvincular.

### Importar alunos
- **Entrada:** CSV ou XLSX (e "colar da planilha"). Modelo para baixar com as colunas: nome,
  e-mail, telefone, objetivo, observações, vencimento e valor da mensalidade (opcionais).
- **Mapeamento de colunas** com sugestão automática pelo nome do cabeçalho.
- **Pré-visualização** com validação linha a linha (nome obrigatório, e-mail e telefone válidos),
  detecção de **duplicados** (mesmo e-mail ou telefone, dentro do arquivo e contra os já cadastrados)
  com opção de pular ou atualizar. Limite de 500 linhas por importação.
- **Resultado:** "38 importados, 2 duplicados, 1 com erro" com baixar a lista de erros.
- **Convidar em lote:** depois de importar, "Gerar links de convite" e copiar a lista (nome + link)
  ou enviar um a um pelo WhatsApp.
- **Migrar de outro app:** o MFIT e outros não têm formato de exportação conhecido por nós. Proposto:
  aceitar qualquer planilha pelo mapeamento acima e, se o personal tiver as fichas em foto/PDF, usar a
  importação por IA que já existe. **Não** prometer migração automática de um app específico.
- Reaproveita a tela `/painel/importar` (hoje de fichas) com duas abas: Alunos e Fichas.

### Dados
```sql
create table if not exists public.student_invites (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.students (id) on delete cascade,
  personal_id uuid not null references public.profiles (id) on delete cascade,
  token_hash  text not null unique,          -- guarda só o hash; o token vai no link
  expires_at  timestamptz not null default now() + interval '14 days',
  used_at     timestamptz,
  revoked_at  timestamptz,
  created_at  timestamptz not null default now()
);
create table if not exists public.claim_attempts (
  id          bigserial primary key,
  user_id     uuid references auth.users (id) on delete cascade,
  ip          inet,
  ok          boolean not null,
  created_at  timestamptz not null default now()
);
alter table public.profiles add column if not exists onboarding_dismissed_at timestamptz;
alter table public.students add column if not exists import_batch uuid; -- para desfazer uma importação
```
- `claim_student_by_token(token)` (security definer) marca `used_at`, vincula `user_id` e retorna o aluno.
- **Desfazer importação:** botão por 24 h, remove os alunos do lote que ainda não foram vinculados.

### Telas
Checklist no `/painel`; "Importar planilha" em Alunos e em `/painel/importar`; convite com link, QR
e WhatsApp no cartão do aluno; `/convite/[token]` público; limite de tentativas com mensagem clara.

### Critérios de aceite
- [ ] Personal novo vê o checklist e cada passo leva à tela certa; o passo conclui sozinho.
- [ ] Link válido vincula o aluno (novo e existente); link usado, vencido ou revogado mostra erro claro.
- [ ] 10 tentativas erradas de código bloqueiam por 15 min, sem revelar se o código existe.
- [ ] Importar 200 linhas com 5 duplicados e 3 erros: pré-visualização correta e resultado certo.
- [ ] Reimportar o mesmo arquivo não duplica ninguém.
- [ ] Desfazer remove só os do lote ainda sem vínculo.
- [ ] Planilha com acentos e `;` como separador (Excel brasileiro) é lida corretamente.

### Fora do escopo
Integração direta com MFIT ou outros apps, importar histórico de treino, convite por SMS, onboarding do aluno.

### Decisões em aberto
1. Validade do link: 14 dias (proposto) ou sem validade até o uso?
2. Remover o código de 6 caracteres da tela do aluno depois que o link estiver no ar? Proposto:
   manter como alternativa, com o limite de tentativas.

---

## 6. Hábitos e diário alimentar

### Alerta antes de começar (legal)
No Brasil, **prescrever plano alimentar é atividade privativa de nutricionista**. O app é para
personal trainers. Por isso esta spec **não** inclui "montar dieta": faz **hábitos** (água, sono,
passos, suplemento já prescrito, etc.) e **diário alimentar** (o aluno registra o que comeu e o
personal acompanha e comenta de forma geral, sem prescrever). Montar plano alimentar e calcular dieta
fica para uma fase 2, **apenas** para usuário com papel `nutricionista` (registro profissional
validado) ou em integração com um nutricionista. **Validar com um profissional/jurídico antes de
construir a fase 2.**

### Objetivo
Mostrar ao personal o que acontece fora do treino (sono, água, alimentação) e dar ao aluno uma
sequência diária que o mantém no app todos os dias, não só nos dias de treino.

### Fase A, hábitos
- **Biblioteca de hábitos:** água (copos ou ml), sono (horas), passos, alongar, tomar suplemento
  prescrito (sim/não), meditar, e **hábitos personalizados** do personal.
- **Atribuição:** o personal atribui hábitos ao aluno (ou a todos), com **meta diária** (ex.: 2 L,
  8 h) e dias da semana.
- **Registro do aluno:** tela "Hoje" com os hábitos e toque rápido (+1 copo, marcar feito, número). Dá
  para registrar o dia anterior (até 3 dias atrás).
- **Sequência e medalhas:** dias seguidos na meta, melhor sequência, marcos (7, 30, 100 dias). A
  sequência perdoa **1 falha por semana** (evita desistência por um dia ruim).
- **Passos:** entrada manual agora; automática só com a integração de saúde (adiada).
- **Para o personal:** % de cumprimento por hábito e por aluno nos últimos 7 e 30 dias, no perfil do
  aluno e como sinal no churn. Sem alerta clínico.
- **Lembrete** opcional por hábito (respeita `quiet_hours`).

### Fase B, diário alimentar (sem prescrição)
- O aluno registra **refeição com foto e/ou texto** (café, almoço, lanche, jantar, outros), horário e
  uma nota ("fome", "comi fora").
- O personal vê a linha do tempo, **reage e comenta** ("boa escolha", "vamos falar sobre o jantar").
  Texto de ajuda lembrando o personal de que orientação alimentar individual é com o nutricionista.
- **Sem contagem de calorias e sem base de alimentos** nesta fase (evita erro e o problema legal).
- **Privacidade:** foto de comida é dado pessoal; vale a mesma regra das fotos de progresso (só o
  aluno e o personal dele). Aluno apaga o que quiser.
- Metas calóricas ou de macros só entram se vierem **informadas por um nutricionista** (campo livre
  "orientação do nutricionista", somente leitura para o aluno).

### Dados
```sql
create table if not exists public.habits (
  id           uuid primary key default gen_random_uuid(),
  personal_id  uuid not null references public.profiles (id) on delete cascade,
  name         text not null,
  kind         text not null check (kind in ('contagem', 'sim_nao', 'numero')),
  unit         text,                       -- copos, h, passos
  is_system    boolean not null default false
);
create table if not exists public.habit_assignments (
  id          uuid primary key default gen_random_uuid(),
  habit_id    uuid not null references public.habits (id) on delete cascade,
  student_id  uuid not null references public.students (id) on delete cascade,
  target      numeric,
  weekdays    smallint[] not null default '{0,1,2,3,4,5,6}',
  remind_at   time,
  active      boolean not null default true,
  unique (habit_id, student_id)
);
create table if not exists public.habit_logs (
  id             uuid primary key default gen_random_uuid(),
  assignment_id  uuid not null references public.habit_assignments (id) on delete cascade,
  student_id     uuid not null references public.students (id) on delete cascade,
  day            date not null,
  value          numeric not null default 0,
  unique (assignment_id, day)
);
create table if not exists public.meal_logs (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.students (id) on delete cascade,
  personal_id uuid not null references public.profiles (id) on delete cascade,
  eaten_at    timestamptz not null default now(),
  meal_type   text check (meal_type in ('cafe', 'almoco', 'lanche', 'jantar', 'outros')),
  note        text,
  photo_path  text,
  coach_note  text,
  reaction    text
);
```
RLS no mesmo molde das avaliações: personal dono e o próprio aluno.

### Telas
- Aluno: `/treino/hoje` (hábitos do dia, sequência) e `/treino/diario` (refeições).
- Personal: aba **Hábitos** e aba **Diário** no perfil do aluno; atribuição em lote; resumo no `/painel`.

### Critérios de aceite
- [ ] Atribuir um hábito a 20 alunos de uma vez; cada um vê só os seus.
- [ ] Registrar o mesmo hábito duas vezes no mesmo dia atualiza, não duplica.
- [ ] Sequência conta corretamente, com a tolerância de 1 falha por semana (testes unitários em `lib/`).
- [ ] Foto do diário só é acessível ao aluno e ao personal dele (teste de acesso).
- [ ] Nenhuma tela do app calcula calorias, prescreve dieta ou sugere porções.
- [ ] Hábito desativado some do dia mas mantém o histórico.

### Fora do escopo (fase 1)
Plano alimentar, calorias e macros, base de alimentos, código de barras, receitas, integração com
MyFitnessPal. Passos automáticos (depende da integração de saúde).

### Decisões em aberto
1. **Papel nutricionista** na fase 2 (conta própria, validação do registro) ou integrar com
   terceiro? Precisa de parecer jurídico antes.
2. Diário com foto desde o início (proposto, é o que o personal pede) ou só hábitos na primeira entrega?
3. Medalhas e sequência visíveis ao personal ou só ao aluno? Proposto: ambos.

---

## 7. Automações

> **Status (dez/2026):** primeira versão implementada com 3 receitas (boas-vindas, aluno sumido,
> parabéns por recorde), marca visível "mensagem automática", cron diário para o sumido e envio
> imediato de boas-vindas e recorde por `/api/push/dispatch`. Código em `lib/automations.ts`
> (lógica, com testes) e `lib/automationsRun.ts` (execução). Faltam as demais receitas, regras
> próprias, escopo por grupo, atraso (`delay_hours`) e as ações push/aviso ao personal.

### Objetivo
O personal define regras simples do tipo "se acontecer X, faça Y" e o app cuida do contato de rotina
(boas-vindas, aluno sumido, aniversário, lembrete de check-in), sem esforço manual e sem parecer robô.

### Histórias
- Como personal, ligo uma **receita pronta** ("Aluno sumido há 5 dias → mensagem") com um toque.
- Como personal, crio uma regra própria escolhendo gatilho, condições, atraso e mensagem.
- Como personal, vejo o **histórico** do que foi enviado, para quem e quando, e desligo por aluno.
- Como aluno, recebo uma mensagem no chat com o nome do personal, e posso responder normalmente.

### Gatilhos (cada um vem de um dado que já existe ou das features acima)
| Gatilho | Fonte |
|---|---|
| Aluno vinculou a conta (boas-vindas) | `claim_student` (item 4) |
| Sem treinar há N dias | `session_logs` / adesão |
| Terminou um treino | `session_logs` |
| Bateu recorde | `TreinoExec` / `session_sets` |
| Ficha ou fase acaba em N dias | `workout_schedule` / ciclos |
| Aniversário | `students` (campo novo `birth_date`) |
| Check-in não respondido | item 2 |
| Mensalidade vence / atrasou | item 1 |
| Hábito abaixo da meta por N dias | item 6 |
| Risco de churn subiu para "alto" | `lib/churn.ts` |

### Ações
1. **Mensagem no chat** do aluno (conta como o personal, com marca discreta "mensagem automática").
2. **Notificação push**.
3. **Aviso para o próprio personal** ("Ana faz 3 semanas sem treinar").
4. Fase 2: aplicar um modelo de ficha, mudar etiqueta do aluno.

### Regras
- **Mensagem com variáveis:** `{nome}`, `{personal}`, `{dias}`, `{treino}`, `{valor}`. Pré-visualização
  com um aluno real antes de ligar.
- **Receitas prontas** para começar (cada uma editável): boas-vindas; sumido há 5 dias; parabéns pelo
  recorde; aniversário; "sua fase termina em 7 dias"; check-in pendente; mensalidade a vencer.
- **Atraso (delay):** executar na hora, no próximo horário comercial ou daqui a N horas. Respeita
  `quiet_hours` e o horário de silêncio do personal.
- **Anti-spam:** no máximo **1 mensagem automática por aluno por dia** e **3 por semana**; a mesma
  regra não dispara duas vezes para o mesmo evento (`dedupe_key = regra:aluno:evento`).
- **Segurança de conteúdo:** só texto escrito pelo personal (ou receita editada por ele). A IA não
  escreve e envia sozinha.
- **Não incomodar:** se o aluno respondeu ao personal nas últimas 24 h, regras de "sumido" e
  "lembrete" pausam. Aluno pode silenciar mensagens automáticas (preferência no app).
- **Escopo:** regra vale para todos os alunos, um grupo ou um aluno; cada aluno pode ser **excluído**.
- **Execução:** o cron diário avalia gatilhos por tempo (sumido, aniversário, vencimentos). Gatilhos
  por evento (terminou treino, recorde, vinculou) entram numa fila (`automation_events`) criada por
  trigger no banco e processada na próxima rodada e por uma rota chamada logo após o evento. Idempotente:
  rodar duas vezes não reenvia.
- **Falha:** erro de envio fica no histórico com o motivo; nunca bloqueia o app do aluno.
- **Limite de plano** (futuro): número de regras ativas.

### Dados
```sql
create table if not exists public.automations (
  id           uuid primary key default gen_random_uuid(),
  personal_id  uuid not null references public.profiles (id) on delete cascade,
  name         text not null,
  trigger      text not null,
  params       jsonb not null default '{}',     -- ex.: {"days": 5}
  delay_hours  smallint not null default 0,
  action       text not null check (action in ('chat', 'push', 'notify_personal')),
  message      text not null,
  scope        text not null default 'all' check (scope in ('all', 'group', 'student')),
  student_ids  uuid[] not null default '{}',
  excluded_ids uuid[] not null default '{}',
  active       boolean not null default false,
  created_at   timestamptz not null default now()
);
create table if not exists public.automation_runs (
  id             uuid primary key default gen_random_uuid(),
  automation_id  uuid not null references public.automations (id) on delete cascade,
  student_id     uuid not null references public.students (id) on delete cascade,
  dedupe_key     text not null unique,
  status         text not null check (status in ('enviado', 'ignorado', 'erro')),
  reason         text,                          -- "limite diário", "aluno respondeu", etc.
  created_at     timestamptz not null default now()
);
alter table public.students add column if not exists birth_date date;
alter table public.notification_prefs add column if not exists automations boolean not null default true;
```
RLS: personal dono; o aluno não lê `automations` (só recebe o resultado como mensagem).

### Telas
`/painel/automacoes`: receitas (ligar/desligar), minhas regras (criar/editar com pré-visualização),
histórico com filtros e motivo de "ignorado". No perfil do aluno: botão "Pausar automações".

### Critérios de aceite
- [ ] Ligar a receita "sumido há 5 dias" envia uma única mensagem quando o aluno completa 5 dias e
      não repete enquanto ele não treinar de novo.
- [ ] Nunca mais de 1 automática por aluno por dia e 3 por semana (teste com várias regras ao mesmo tempo).
- [ ] Respeita horário de silêncio e as preferências do aluno.
- [ ] Pré-visualização mostra a mensagem final com variáveis substituídas.
- [ ] Aluno que respondeu há < 24 h não recebe lembrete de "sumido".
- [ ] Regra sem mensagem ou com variável inexistente não pode ser ativada.
- [ ] Histórico mostra enviado, ignorado (com motivo) e erro; reexecutar o cron não duplica.
- [ ] Mensagem aparece no chat com a marca "automática".

### Fora do escopo
Fluxos com várias etapas e condições encadeadas, WhatsApp/SMS/e-mail, mensagens escritas por IA sem
revisão, A/B de mensagens.

### Decisões em aberto
1. **Marca "mensagem automática":** visível (proposto, mais honesto) ou invisível?
2. **Frequência do cron:** o plano atual roda 1×/dia. Gatilhos por hora (delay curto) exigem cron
   mais frequente ou uma fila; proposto manter diário na primeira versão e delay mínimo de "próxima manhã".
3. Campo de aniversário vira obrigatório no cadastro ou opcional? Proposto: opcional.

---

## Checklist técnico transversal
- Toda tabela nova: RLS ligada, policies testadas com um aluno e um personal de exemplo, índices por
  `student_id`/`personal_id`.
- Rotas novas exigem sessão e confirmam que o aluno pertence ao personal; webhooks validam token.
- Uso de IA passa por `ai_usage` com limite e tratamento de erro.
- Push e mensagens automáticas respeitam `notification_prefs` e `quiet_hours`.
- Tema claro/escuro: telas novas usam só as classes existentes (`ink`, `zinc`, `text-on-brand`).
- Funciona no celular a 375 px de largura e com leitor de tela nos botões novos.
- Testes unitários em `lib/` para a lógica (régua de cobrança, sequência de hábitos, métricas da
  devolutiva, anti-spam das automações) e um teste de ponta a ponta por feature.
- `npm run build` e `npm test` verdes antes do PR.
