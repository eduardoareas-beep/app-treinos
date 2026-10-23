# Especificação: gaps de prioridade alta em relação ao Welltrainer

Escopo: os 4 itens de prioridade alta da comparação com o Welltrainer.

1. Cobrança integrada (Pix e cartão via Asaas)
2. IA para montar ficha
3. Importar fichas antigas (foto, PDF, Excel)
4. Periodização com progressão de carga e modelos próprios

Cada seção traz: objetivo, histórias de usuário, regras, modelo de dados (SQL para
`supabase/schema.sql`), integração externa, telas/rotas, critérios de aceite e o que
fica de fora.

Base atual relevante:
- **Financeiro:** a tabela `payments` só registra mensalidades (`amount`, `due_date`, `paid`), sem processar pagamento. Tela em `components/FinanceiroClient.tsx`.
- **Modelos de ficha:** fixos no código (`lib/templates.ts`). O personal não salva modelos próprios.
- **Fichas:** `workouts` → `workout_days` → `workout_items`, com agenda (`workout_schedule`, `start_date`, `weeks`). Duplicar uma ficha com término cria a próxima fase.
- **Registro:** `session_sets` guarda reps e kg por série; `lib/progress.ts` calcula carga máxima, volume e 1RM.
- **Servidor:** rotas em `app/api/*`; o cliente admin (`lib/supabase/admin.ts`) usa `SUPABASE_SERVICE_ROLE_KEY`.

## Ordem sugerida

| Fase | Item | Por quê |
|---|---|---|
| 1 | **4. Progressão de carga + modelos próprios** | Não depende de serviço externo e cria a tabela `templates`, que os itens 2 e 3 usam como destino. |
| 2 | **2. IA para montar ficha** | Cria a camada de IA (`lib/ai/`) e o formato de ficha em JSON que o item 3 reaproveita. |
| 3 | **3. Importar fichas** | Mesmo esquema de saída do item 2, com entrada de arquivos. |
| 4 | **1. Cobrança via Asaas** | Maior valor de negócio, mas exige conta no Asaas, testes em sandbox e cuidado com dados financeiros. Pode correr em paralelo às fases 2 e 3. |

---

## 1. Cobrança integrada (Pix e cartão via Asaas)

### Objetivo
O personal cria a mensalidade do aluno, o app gera a cobrança recorrente no Asaas, o
aluno paga por Pix ou cartão por um link e o app dá baixa sozinho quando o pagamento
cai. Hoje o personal anota tudo à mão.

### Decisão de arquitetura: quem recebe o dinheiro
O dinheiro precisa cair **na conta do personal**, não na do app.

| Opção | Como funciona | Prós | Contras |
|---|---|---|---|
| **A. Conta própria do personal (MVP)** | O personal cria a conta no Asaas, gera uma chave de API e cola no app. O app chama a API do Asaas em nome dele. | Simples. O app não toca no dinheiro e não faz KYC. A taxa do Asaas é cobrada direto do personal. | O personal precisa abrir a conta no Asaas por fora. |
| B. Subcontas criadas pelo app | O app vira parceiro do Asaas e cria uma subconta por personal via API. | Cadastro sem sair do app; o app pode cobrar uma taxa por split. | Contrato de parceria, KYC pelo app, responsabilidade regulatória maior. |

**Recomendação:** começar pela **A**. Os dados ficam em `payment_accounts` e as rotas
recebem a conta como parâmetro, então dá para migrar para a B sem refazer as telas.

### Histórias
- Como personal, conecto minha conta do Asaas colando minha chave de API e escolhendo produção ou sandbox.
- Como personal, crio a mensalidade de um aluno: valor, dia de vencimento, Pix ou cartão.
- Como personal, copio ou mando por WhatsApp o link de pagamento do aluno.
- Como aluno, vejo no app "Mensalidade de novembro — R$ 250 — vence 10/11" com o botão **Pagar**.
- Como personal, vejo cada cobrança passar para "Paga" sozinha quando o aluno paga, e "Vencida" quando atrasa.
- Como personal, cancelo a assinatura de um aluno que saiu.

### Regras
- **Chave de API do personal:**
  - nunca vai para o navegador; só as rotas do servidor a leem;
  - é guardada criptografada (AES-256-GCM, com a chave `PAYMENT_KEY_SECRET` só no servidor);
  - ao conectar, o app valida a chave com uma chamada simples ao Asaas antes de salvar;
  - a tela mostra apenas "conectado (sandbox/produção)" e os 4 últimos caracteres.
- **Cliente no Asaas:** o Asaas exige `name` e `cpfCnpj` para criar o cliente. O cadastro do aluno ganha o campo CPF, obrigatório só para cobrança. O app cria o cliente na primeira cobrança e guarda o id (`asaas_customer_id`).
- **Assinatura:** `POST /subscriptions` com `customer`, `billingType` (`PIX`, `CREDIT_CARD` ou `UNDEFINED`), `value`, `nextDueDate`, `cycle: MONTHLY` e `externalReference = id da assinatura no app`.
  - Use `UNDEFINED` como padrão: o aluno escolhe Pix ou cartão no link (`invoiceUrl`) e o app nunca recebe dados de cartão.
  - Assinatura com Pix gera uma cobrança Pix por mês; isso **não** é "Pix Automático" (débito sem confirmação), que fica fora do escopo.
- **Cobranças:** o Asaas gera uma cobrança por ciclo. O app espelha cada uma em `payments` (o mesmo lugar onde o Financeiro já lê), com `provider_payment_id`, `invoice_url` e `status`.
- **Webhook:** rota `POST /api/webhooks/asaas`.
  - Valida o header `asaas-access-token` contra o token gerado pelo app para aquele personal. Nunca usar a chave de API como token do webhook.
  - Eventos tratados: `PAYMENT_CREATED`, `PAYMENT_CONFIRMED` (pago, saldo ainda não disponível), `PAYMENT_RECEIVED` (saldo disponível), `PAYMENT_OVERDUE`, `PAYMENT_REFUNDED`, `PAYMENT_DELETED`.
  - Idempotente: guarda o `id` do evento e ignora repetidos. Responde 200 rápido.
  - Campos novos no payload não podem quebrar o processamento.
- **Status no app:** `pending` → `confirmed` → `received`, ou `overdue`, `refunded`, `canceled`. Para o personal, "Paga" = `confirmed` ou `received`.
- **Baixa manual continua existindo** (aluno que paga em dinheiro), marcada como `provider = manual`.
- **Notificações (reaproveita a Fase 3):**
  - aluno: "Mensalidade disponível" na criação e "Vence amanhã" no cron diário;
  - personal: "Ana pagou R$ 250" no recebimento e "Mensalidade vencida" quando atrasa.
- **Sandbox primeiro:** toda conta conectada indica o ambiente. Usar `api-sandbox.asaas.com` em desenvolvimento. Confirmar URLs base e header de autenticação na documentação oficial na hora de implementar.

### Modelo de dados
```sql
-- Conta de pagamento do personal (opção A: chave própria do Asaas)
create table if not exists public.payment_accounts (
  personal_id     uuid primary key references public.profiles (id) on delete cascade,
  provider        text not null default 'asaas' check (provider in ('asaas')),
  environment     text not null check (environment in ('sandbox', 'production')),
  api_key_enc     text not null,        -- criptografada no servidor
  api_key_last4   text not null,
  webhook_token   text not null,        -- gerado pelo app, enviado pelo Asaas no header
  connected_at    timestamptz not null default now()
);
alter table public.payment_accounts enable row level security;
-- Sem nenhuma policy: só o servidor (service role) lê e escreve.
-- A tela usa a view abaixo, que não expõe a chave.
create or replace view public.my_payment_account
with (security_invoker = false) as
  select personal_id, provider, environment, api_key_last4, connected_at
    from public.payment_accounts where personal_id = auth.uid();

alter table public.students add column if not exists cpf text;
alter table public.students add column if not exists asaas_customer_id text;

create table if not exists public.subscriptions (
  id                       uuid primary key default gen_random_uuid(),
  personal_id              uuid not null references public.profiles (id) on delete cascade,
  student_id               uuid not null references public.students (id) on delete cascade,
  description              text not null default 'Mensalidade',
  amount                   numeric(10,2) not null check (amount > 0),
  due_day                  smallint not null check (due_day between 1 and 28),
  billing_type             text not null default 'UNDEFINED'
                           check (billing_type in ('UNDEFINED', 'PIX', 'CREDIT_CARD')),
  status                   text not null default 'active' check (status in ('active', 'canceled')),
  provider_subscription_id text unique,
  created_at               timestamptz not null default now()
);

alter table public.payments add column if not exists subscription_id uuid
  references public.subscriptions (id) on delete set null;
alter table public.payments add column if not exists provider text not null default 'manual'
  check (provider in ('manual', 'asaas'));
alter table public.payments add column if not exists provider_payment_id text unique;
alter table public.payments add column if not exists invoice_url text;
alter table public.payments add column if not exists status text not null default 'pending'
  check (status in ('pending', 'confirmed', 'received', 'overdue', 'refunded', 'canceled'));
alter table public.payments add column if not exists net_amount numeric(10,2);

create table if not exists public.webhook_events (
  id           text primary key,          -- id do evento enviado pelo Asaas
  personal_id  uuid references public.profiles (id) on delete cascade,
  event        text not null,
  payload      jsonb not null,
  received_at  timestamptz not null default now()
);
alter table public.webhook_events enable row level security; -- só service role
```
- `payments.paid` continua existindo e passa a ser derivado do status (`confirmed`/`received` ⇒ `true`), para a tela atual não quebrar.
- RLS de `subscriptions`: o personal faz tudo nas dele; o aluno só lê as próprias.
- RLS de `payments`: hoje só o personal vê. Adicionar leitura para o aluno das próprias cobranças.

### Rotas de servidor
| Rota | O que faz |
|---|---|
| `POST /api/payments/connect` | Valida a chave no Asaas, criptografa, salva e mostra ao personal a URL e o token do webhook a cadastrar no Asaas. |
| `DELETE /api/payments/connect` | Desconecta a conta (apaga a chave). |
| `POST /api/payments/subscriptions` | Cria o cliente no Asaas se faltar e cria a assinatura. Grava `subscriptions`. |
| `DELETE /api/payments/subscriptions/:id` | Cancela no Asaas e marca `canceled`. |
| `POST /api/webhooks/asaas` | Recebe os eventos, valida o token, atualiza `payments` e cria notificações. |

Toda rota (menos o webhook) exige personal logado e confere que o aluno é dele.

### Telas
- **Financeiro → "Conectar Asaas"**: passo a passo (criar a conta, gerar a chave, colar, cadastrar o webhook com URL e token prontos para copiar), escolha sandbox/produção e estado da conexão.
- **Perfil do aluno**: campo CPF e card "Mensalidade" (valor, vencimento, status da assinatura, botões **Copiar link** e **Enviar no WhatsApp**).
- **Financeiro**: colunas status, forma de pagamento e valor líquido; filtros Pendente / Paga / Vencida.
- **Aluno → "Pagamentos"** (`/treino/pagamentos`): próximas cobranças com o botão **Pagar** (abre `invoice_url`) e o histórico.

### Critérios de aceite
- [ ] Conectar com chave inválida mostra erro e não salva nada.
- [ ] A chave nunca aparece em nenhuma resposta de API, log ou tela (só os 4 últimos caracteres).
- [ ] Em sandbox: criar a mensalidade gera a assinatura e a primeira cobrança aparece no Financeiro com link.
- [ ] Simular o pagamento no sandbox marca a cobrança como "Paga" em até 1 minuto e notifica o personal.
- [ ] O mesmo evento enviado duas vezes não duplica nada.
- [ ] Webhook com token errado retorna 401 e não altera nada.
- [ ] Aluno sem CPF: o app pede o CPF antes de criar a cobrança.
- [ ] Um aluno não vê as cobranças de outro (RLS testada).
- [ ] Cobranças manuais antigas continuam aparecendo e funcionando.

### Fora do escopo
Subcontas e split (opção B), Pix Automático, boleto, cobrança avulsa e parcelada,
emissão de nota fiscal, cobrança da assinatura do próprio app (planos do personal).

### Decisões em aberto
- O app vai cobrar dos personais por plano (como o Welltrainer)? Se sim, essa cobrança é outro fluxo (o app como recebedor) e merece especificação própria.
- Multa e juros por atraso: o personal configura, ou fica fixo?

---

## 2. IA para montar ficha

### Objetivo
O personal descreve o aluno e o objetivo em texto livre ("mulher, 35 anos, iniciante,
3x por semana, quer emagrecer, dor no joelho direito") e recebe uma **ficha em rascunho**
pronta para revisar no construtor que já existe.

### Histórias
- Como personal, clico em "Gerar com IA" no perfil do aluno, ajusto a descrição e vejo a ficha proposta em segundos.
- Como personal, a IA já considera a anamnese do aluno (lesões, restrições, PAR-Q) e a última avaliação.
- Como personal, a IA usa os exercícios da **minha biblioteca** sempre que possível, para não perder fotos e vídeos.
- Como personal, peço ajustes em texto ("troca agachamento livre por leg press", "mais volume de costas") antes de salvar.
- Como personal, salvo como ficha do aluno ou como modelo próprio (item 4).

### Regras
- **A IA nunca salva sozinha.** O resultado é um rascunho mostrado na tela; nada vai para o banco antes do personal clicar em "Criar ficha".
- **Contexto enviado à IA:** descrição do personal, objetivo, sexo, idade, nível, anamnese (lesões, restrições, medicamentos, respostas "sim" do PAR-Q), dias por semana, duração da sessão e a lista de exercícios da biblioteca do personal (só nome e grupo muscular).
  - Não enviar nome completo, e-mail, telefone ou CPF do aluno.
  - Avisar na tela que dados de saúde do aluno são enviados para gerar a ficha.
- **Saída:** JSON estrito no formato abaixo, validado no servidor antes de chegar à tela.
- **Exercícios fora da biblioteca:** permitidos, marcados como "novo" no rascunho. Ao criar a ficha, o personal escolhe entre ligar a um exercício existente ou criar na biblioteca.
- **Segurança:**
  - se o PAR-Q tiver algum "sim", a ficha vem com um aviso "liberação médica recomendada";
  - a IA não dá diagnóstico nem prescrição médica; restrições viram substituições de exercício.
- **Limite de uso** por personal (ex.: 30 gerações por dia) para controlar custo. Contador em `ai_usage`.

### Formato de saída (compartilhado com o item 3)
```ts
// lib/ai/workoutSchema.ts — validado com zod no servidor
type DraftWorkout = {
  name: string;                       // "ABC — Emagrecimento iniciante"
  goal: string;
  notes: string | null;               // avisos (ex.: liberação médica)
  schedule: { mode: "none" | "weekly" | "rotation"; weekdays: number[] | null };
  days: {
    label: string;                    // "A", "B"...
    title: string;                    // "Inferiores"
    items: {
      exercise_id: string | null;     // id da biblioteca quando houver correspondência
      name: string;
      muscle_group: string;           // um de MUSCLE_GROUPS
      sets: string;                   // "3"
      reps: string;                   // "10-12"
      load: string | null;            // "moderada", "RPE 7" ou kg
      rest_seconds: number;
      notes: string | null;
    }[];
  }[];
};
```

### Integração com o Claude (API da Anthropic)
- **SDK:** `@anthropic-ai/sdk`, chamado só no servidor, em `app/api/ai/generate-workout/route.ts`. Chave em `ANTHROPIC_API_KEY` (só no servidor).
- **Modelo:** `claude-opus-5-5` (padrão recomendado), com `output_config.effort` definido explicitamente (sugestão: `medium`; medir `low` com exemplos reais antes de baixar). O `claude-sonnet-5-5` é uma alternativa mais barata ($2/$10 por milhão de tokens contra $4/$20), mas a troca deve ser decidida medindo a qualidade num conjunto de exemplos.
- **Saída estruturada:** usar *structured outputs* (`output_config.format` com o JSON Schema de `DraftWorkout`, via `client.messages.parse()`), que garante JSON válido. Não usar `tool_choice` forçado, que não é aceito nos modelos atuais.
- **Thinking:** não pode ser desligado no Opus 5.5; a profundidade é controlada só pelo `effort`.
- **Recusas:** checar `stop_reason` antes de ler o conteúdo; tratar `refusal` com mensagem amigável. Habilitar o parâmetro `fallbacks` do lado do servidor (beta `server-side-fallback-2026-07-01`, `fallbacks: "default"`).
- **Cache de prompt:** o prompt de sistema e a lista da biblioteca do personal são estáveis; marcar com `cache_control` para baratear gerações repetidas.
- **Streaming:** usar `.stream()` + `finalMessage()` e mostrar "Gerando…" com os dias aparecendo conforme chegam.
- **Ajustes ("troca X por Y"):** nova chamada com o rascunho atual + o pedido, devolvendo o rascunho inteiro de novo (mesmo esquema).

### Modelo de dados
```sql
create table if not exists public.ai_usage (
  id           uuid primary key default gen_random_uuid(),
  personal_id  uuid not null references public.profiles (id) on delete cascade,
  feature      text not null check (feature in ('generate_workout', 'import_workout')),
  input_tokens  int,
  output_tokens int,
  created_at   timestamptz not null default now()
);
create index if not exists ai_usage_personal_idx on public.ai_usage (personal_id, created_at desc);
alter table public.ai_usage enable row level security;
-- personal lê o próprio uso; inserção só pelo servidor
```

### Telas
- **Perfil do aluno → Treinos**: botão "✨ Gerar com IA" ao lado de "Usar modelo" e "Nova ficha".
- **Tela de geração**: descrição pré-preenchida com os dados do aluno (editável), dias por semana, duração, nível; botão "Gerar".
- **Prévia do rascunho**: dias e exercícios com o selo "novo" nos que não estão na biblioteca; caixa "Pedir ajuste"; botões **Criar ficha** (vai para o `FichaBuilder` com tudo salvo) e **Salvar como modelo**.

### Critérios de aceite
- [ ] Descrição simples gera uma ficha válida em menos de 30 s, com o número de dias pedido.
- [ ] Aluno com "dor no joelho" na anamnese não recebe agachamento livre nem afundo sem observação.
- [ ] Pelo menos 80% dos exercícios gerados são ligados à biblioteca quando ela tem o equivalente.
- [ ] Resposta fora do esquema nunca chega à tela (validação no servidor + mensagem de erro).
- [ ] Nada é gravado em `workouts` antes de "Criar ficha".
- [ ] O limite diário bloqueia novas gerações e avisa o personal.
- [ ] A chave da Anthropic não aparece no navegador.

### Fora do escopo (por enquanto)
Assistente de perguntas sobre os dados ("quem não evoluiu no supino?"), geração de
plano alimentar e de posts para redes sociais.

---

## 3. Importar fichas antigas (foto, PDF, Excel)

### Objetivo
Trazer em minutos as fichas que o personal já tem no papel, no WhatsApp, em PDF ou em
planilha. É o que mais reduz o atrito para quem vem de outro app.

### Histórias
- Como personal, envio até 10 arquivos de uma vez: foto de ficha, print, PDF ou planilha.
- Como personal, vejo cada arquivo virar um rascunho de ficha e confiro antes de salvar.
- Como personal, escolho para qual aluno vai cada ficha, ou crio o aluno ali mesmo, ou salvo como modelo.
- Como personal, corrijo o que a IA leu errado (nome do exercício, séries, reps) direto na prévia.

### Regras
- **Formatos:** JPG, PNG, HEIC (convertido para JPG no navegador), PDF, XLSX, XLS e CSV. Até 10 arquivos e 10 MB cada.
- **Como cada formato chega à IA:**
  - imagem: bloco `image` (base64);
  - PDF: bloco `document` (base64), lido nativamente pelo modelo;
  - planilha: o modelo não lê Excel diretamente. O servidor converte cada aba em CSV/tabela de texto (biblioteca SheetJS `xlsx`) e envia como texto.
- **Saída:** o mesmo `DraftWorkout` do item 2, em lista (um arquivo pode ter várias fichas, por exemplo A, B e C em abas diferentes), mais um campo `confidence` por exercício (`high` | `low`) e `source_hint` (página ou aba).
- **Nada é criado antes da conferência**, como no item 2. Itens com `confidence = low` aparecem destacados.
- **Correspondência com a biblioteca:** mesmo critério do item 2 (nome normalizado, sem acento, com sinônimos comuns: "supino reto" = "supino reto com barra").
- **Processamento:** um arquivo por chamada, em paralelo (até 3 de cada vez), com o status de cada arquivo na tela (Lendo… / Pronto / Erro). Para importações grandes, pode usar a Batches API (50% mais barata), aceitando a espera.
- **Arquivos enviados** ficam num bucket privado `imports`, apagados após 7 dias.
- **Privacidade:** a ficha pode trazer nome e dados do aluno. Avisar que o arquivo é enviado para a IA processar.
- Conta no mesmo limite de uso (`ai_usage`, `feature = 'import_workout'`).

### Integração com o Claude
- Mesmo modelo, SDK e cuidados do item 2 (`claude-opus-5-5`, structured outputs, checagem de `refusal`, fallbacks), em `app/api/ai/import-workout/route.ts`.
- Limites a respeitar: requisição de até 32 MB e PDF de até 600 páginas. Fora disso, o app recusa o arquivo com uma mensagem clara (nunca truncar em silêncio).
- O prompt traz exemplos de fichas comuns no Brasil ("3x10-12", "4x até a falha", "bi-set", "drop") e instrui a preservar o texto original em `notes` quando não souber encaixar.

### Modelo de dados
```sql
create table if not exists public.import_jobs (
  id           uuid primary key default gen_random_uuid(),
  personal_id  uuid not null references public.profiles (id) on delete cascade,
  file_path    text not null,            -- no bucket privado 'imports'
  file_name    text not null,
  status       text not null default 'pending'
               check (status in ('pending', 'processing', 'ready', 'error', 'saved')),
  result       jsonb,                    -- DraftWorkout[] para a prévia
  error        text,
  created_at   timestamptz not null default now()
);
alter table public.import_jobs enable row level security;
-- personal faz tudo nos próprios jobs

insert into storage.buckets (id, name, public)
values ('imports', 'imports', false) on conflict (id) do nothing;
-- policy: primeiro segmento do caminho = auth.uid()
```

### Telas
- **Alunos → "Importar fichas"** e **Exercícios → "Importar"**: área para arrastar arquivos e lista com o status de cada um.
- **Prévia por arquivo**: miniatura do original ao lado do rascunho editável (para comparar), seletor "Para qual aluno?" (lista + "Novo aluno") e "Salvar como modelo".
- **Botão "Salvar todos os prontos"** para quem importa muitos de uma vez.

### Critérios de aceite
- [ ] Foto nítida de ficha manuscrita comum (3 dias, ~15 exercícios) gera um rascunho com pelo menos 90% dos exercícios corretos.
- [ ] Planilha com uma aba por treino gera uma ficha com um dia por aba.
- [ ] PDF de 2 páginas com 2 fichas gera 2 rascunhos.
- [ ] Arquivo ilegível ou que não é ficha mostra "não encontramos uma ficha neste arquivo", sem criar nada.
- [ ] Nenhuma ficha é criada sem o clique em salvar.
- [ ] Os arquivos somem do storage após 7 dias.

---

## 4. Periodização com progressão de carga e modelos próprios

### Objetivo
Três coisas que hoje o personal faz na mão:
1. **Sugerir a carga** do próximo treino a partir do que o aluno fez.
2. **Salvar as próprias fichas como modelo** e aplicar a vários alunos de uma vez.
3. **Montar um ciclo em fases** (adaptação → hipertrofia → força) de uma vez, em vez de duplicar ficha por ficha.

### Histórias
- Como personal, defino por exercício (ou para a ficha toda) a regra "quando fizer o topo das reps em todas as séries, sobe 2,5 kg".
- Como aluno, ao abrir o treino vejo "Sugestão: 42,5 kg (você fez 3×12 com 40 kg)" e aceito com um toque.
- Como personal, salvo a ficha da Ana como modelo "ABC Hipertrofia — intermediário".
- Como personal, aplico um modelo a 8 alunos de uma vez, com a mesma data de início.
- Como personal, crio um ciclo de 12 semanas: 4 de adaptação, 6 de hipertrofia e 2 de deload. O app cria as 3 fichas encadeadas com as datas certas.

### Regras: progressão de carga
- **Tipos de regra** (por item da ficha, com padrão definido na ficha):
  - `none`: sem sugestão (comportamento atual);
  - `double_progression` (padrão sugerido): faixa de reps "8-12". Se **todas** as séries feitas atingirem o topo da faixa, a próxima sugestão é carga + incremento e reps = base da faixa. Senão, mesma carga e meta de +1 rep;
  - `linear`: sobe o incremento a cada sessão concluída com todas as séries feitas;
  - `percent_1rm`: carga = X% do 1RM estimado (Epley, já existe em `lib/progress.ts`), arredondada ao incremento.
- **Incremento** padrão por grupo muscular, editável: 2,5 kg para membros superiores e 5 kg para inferiores; mínimo de 1 kg para halteres.
- **Regressão:** se o aluno não completar a base da faixa em 2 sessões seguidas, a sugestão volta um incremento.
- A sugestão aparece pré-preenchida no `TreinoExec`, com a explicação. O aluno pode mudar à vontade: o que vale é o que ele registrar.
- O cálculo usa `session_sets` (última sessão do mesmo exercício), num só lugar: `lib/progression.ts`.

### Regras: modelos próprios
- Um modelo é uma ficha **sem aluno**: mesmos dias e exercícios, mais a agenda padrão e as regras de progressão.
- Os modelos fixos de `lib/templates.ts` continuam como "Modelos do app"; os do personal aparecem em "Meus modelos".
- **Aplicar a vários alunos:** escolher alunos (com filtro), data de início e duração. Cria uma ficha por aluno, cada uma independente (editar uma não muda as outras nem o modelo).
- Aplicar a um aluno que já tem ficha ativa no período mostra o mesmo aviso de sobreposição do `ScheduleEditor` e oferece "começar quando a atual terminar".

### Regras: ciclos (periodização)
- Um ciclo é uma sequência de fases; cada fase = modelo (ou ficha) + número de semanas + ajuste opcional de séries, reps e intensidade (ex.: deload = 60% das séries e −10% de carga).
- Criar o ciclo para um aluno gera N fichas com `start_date` encadeadas, reaproveitando a lógica de "duplicar = próxima fase" que já existe.
- A aba Treinos do aluno mostra a linha do tempo: "Adaptação (sem 1–4) → Hipertrofia (sem 5–10) → Deload (sem 11–12)".

### Modelo de dados
```sql
-- Modelos próprios do personal
create table if not exists public.templates (
  id             uuid primary key default gen_random_uuid(),
  personal_id    uuid not null references public.profiles (id) on delete cascade,
  name           text not null,
  goal           text,
  level          text check (level in ('iniciante', 'intermediario', 'avancado')),
  schedule_mode  text not null default 'none' check (schedule_mode in ('none', 'weekly', 'rotation')),
  weekdays       smallint[],              -- agenda padrão para o modo weekly
  data           jsonb not null,          -- DraftWorkout (mesmo formato dos itens 2 e 3)
  created_at     timestamptz not null default now()
);
alter table public.templates enable row level security; -- personal faz tudo nos próprios

-- Regra de progressão por item (padrão da ficha em workouts)
alter table public.workouts add column if not exists progression_rule text not null default 'none'
  check (progression_rule in ('none', 'double_progression', 'linear', 'percent_1rm'));
alter table public.workout_items add column if not exists progression_rule text
  check (progression_rule in ('none', 'double_progression', 'linear', 'percent_1rm'));
alter table public.workout_items add column if not exists increment_kg numeric(4,2);
alter table public.workout_items add column if not exists percent_1rm smallint
  check (percent_1rm between 30 and 100);

-- Ciclo: agrupa as fichas de um aluno em fases
create table if not exists public.cycles (
  id           uuid primary key default gen_random_uuid(),
  personal_id  uuid not null references public.profiles (id) on delete cascade,
  student_id   uuid not null references public.students (id) on delete cascade,
  name         text not null,
  start_date   date not null,
  created_at   timestamptz not null default now()
);
alter table public.workouts add column if not exists cycle_id uuid references public.cycles (id) on delete set null;
alter table public.workouts add column if not exists phase_name text;   -- "Adaptação"
```
- RLS de `cycles`: o personal faz tudo; o aluno lê os próprios (para a linha do tempo).
- "Aplicar a vários alunos" roda numa RPC `apply_template(template_id, student_ids[], start_date, weeks)` com `security invoker`, que cria tudo numa transação e retorna os ids criados.

### Telas
- **Construtor de ficha**: seletor "Progressão" no topo (padrão da ficha) e no item ("usar padrão" / regra própria / incremento); botão **Salvar como modelo**.
- **Novo menu "Modelos"** (`/painel/modelos`): lista "Meus modelos" e "Modelos do app", com editar, duplicar, excluir e **Aplicar a alunos**.
- **Aplicar a alunos** (modal): busca e seleção de alunos (com filtro por status de adesão), data de início, duração e prévia de conflitos.
- **Perfil do aluno → Treinos → "Montar ciclo"**: adicionar fases (modelo + semanas + ajuste) e ver a linha do tempo antes de criar.
- **TreinoExec (aluno)**: linha "Sugestão: 42,5 kg × 8 — você fez 3×12 com 40 kg" com o botão "usar", acima das séries.

### Critérios de aceite
- [ ] Faixa 8-12 e 3×12 com 40 kg na última sessão ⇒ sugestão de 42,5 kg × 8 (membro superior).
- [ ] 3×10 com 40 kg ⇒ sugestão de 40 kg × 11.
- [ ] Duas sessões seguidas abaixo da base da faixa ⇒ sugestão cai um incremento.
- [ ] Exercício sem histórico ⇒ sem sugestão (usa o prescrito, como hoje).
- [ ] Aplicar um modelo a 8 alunos cria 8 fichas independentes numa única operação; se falhar no meio, nada é criado.
- [ ] Ciclo de 4+6+2 semanas a partir de 03/11 cria 3 fichas com início em 03/11, 01/12 e 12/01.
- [ ] Editar uma ficha criada a partir do modelo não altera o modelo nem as outras fichas.

### Fora do escopo
Periodização ondulatória diária, RPE/RIR por série, autorregulação por velocidade
e bloco de testes de 1RM.

---

## Checklist técnico transversal
- [ ] Novas tabelas com RLS ativada e testada com 2 personals e 2 alunos.
- [ ] Segredos novos só no servidor: `ANTHROPIC_API_KEY`, `PAYMENT_KEY_SECRET`. Adicionar ao `.env.local.example`, ao README e à Vercel.
- [ ] Validar com zod tudo o que vem da IA e do webhook antes de gravar.
- [ ] Tipos novos em `lib/types.ts`.
- [ ] Migrações idempotentes (`if not exists`), seguindo o padrão do `schema.sql`.
- [ ] Testes de lógica para `lib/progression.ts` (casos da seção 4) e para o mapeamento de status do webhook.
