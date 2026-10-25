# Especificação: progressão de carga, treino sem internet e integração com apps de saúde

Escopo: itens 2, 5 e 11 da lista de pendências.

| # | Feature | Prioridade | Tamanho |
|---|---|---|---|
| 2 | Progressão de carga e periodização | Alta | Médio (3 partes independentes) |
| 5 | Funcionar sem internet | Média | Médio |
| 11 | Relógios e apps de saúde | Baixa | Grande (por fases, depende de apps nativos) |

---

## 2. Progressão de carga e periodização

Três partes que podem ser entregues separadamente: **2a** sugestão de carga, **2b** ciclos
(periodização) e **2c** modelos do personal aplicados a vários alunos.

### 2a. Sugestão automática de carga

**Regra por exercício** (novo campo `workout_items.progression jsonb`, padrão `{"type": "double"}`):

| Tipo | Como funciona | Exemplo |
|---|---|---|
| `double` (dupla progressão, padrão) | Usa a faixa de reps da ficha (ex.: "8-12"). Quando o aluno fez **todas** as séries no topo da faixa com a mesma carga, a próxima sessão sugere carga + incremento e volta ao início da faixa. | 3×12 com 40 kg → sugere 42,5 kg × 8 |
| `linear` | Toda sessão com todas as séries feitas nas reps prescritas sobe o incremento. | 5×5 com 60 kg → 62,5 kg |
| `none` | Sem sugestão (repete a última). | Exercícios técnicos, peso do corpo |

- **Incremento:** padrão 2,5 kg para membros superiores e 5 kg para Pernas e Glúteos (pelo grupo
  muscular do item). O personal pode mudar por exercício (`progression.step_kg`).
- **Sem faixa de reps** (ex.: "10" fixo) em `double`: comporta-se como `linear`.
- **Falha:** se o aluno fez menos reps que o início da faixa em 2 sessões seguidas com a mesma carga,
  sugere **−10%** (arredondado para o incremento) e mostra "carga reduzida para recuperar".
- **Fonte:** as séries de `session_sets` da última sessão daquele exercício (mesma chave
  `exerciseKey` que já é usada em "Última vez").
- Função pura `suggestLoad(item, lastSessions)` em `lib/progression.ts`, com testes.

**Na execução do treino (aluno):**
- As linhas de carga já vêm preenchidas com a **sugestão** (hoje vêm com a última carga).
- Chip ao lado do exercício: "↑ 42,5 kg (você bateu 3×12)" ou "= 40 kg (faltou 1 série no topo)".
  Tocar mostra a explicação da regra.
- O aluno pode ignorar e digitar outra carga, como hoje.

**Na ficha (personal):**
- Em cada exercício de musculação: seletor "Progressão" (Dupla / Linear / Sem) e incremento.
- Na aba Evolução: por exercício, quantas vezes a sugestão foi aceita ou ignorada nas últimas 8
  semanas (compara a carga feita com a sugerida; a sugestão vai junto no `detail` da sessão).

### 2b. Periodização (ciclos)

Hoje uma "fase" é uma ficha com início e número de semanas, e duplicar cria a próxima. O
**planejador de ciclo** automatiza isso:

- Botão **"Planejar ciclo"** na ficha. O personal escolhe uma sequência de fases a partir de
  presets, e pode editar cada uma:

| Preset | Semanas | Séries × reps | Descanso | Observação |
|---|---|---|---|---|
| Adaptação | 3–4 | 2–3 × 12–15 | 45–60 s | Técnica |
| Hipertrofia | 4–8 | 3–4 × 8–12 | 60–90 s | |
| Força | 3–6 | 4–5 × 4–6 | 120–180 s | |
| Deload | 1 | séries −40%, mesmas reps | igual | Carga −10% |

- Ao confirmar, o app **duplica a ficha atual** para cada fase (mesmos dias e exercícios), ajusta
  séries, reps e descanso de cada item conforme a fase e encadeia as datas de início
  (`start_date` da fase seguinte = fim da anterior + 1 dia). Usa o mesmo código de "Duplicar".
- Exercícios em blocos com timer (Tabata etc.) não são alterados pelos presets.
- Linha do tempo na aba Treinos do aluno: fases do ciclo com a atual destacada (os estados
  "agendada / ativa / encerrada" já existem).
- Na virada de fase, o aluno recebe push "Nova fase: Força (4 semanas)". Reaproveita a notificação
  de ficha nova.

### 2c. Modelos do personal e aplicação em lote

- **"Salvar como modelo"** na ficha: grava dias, exercícios, blocos e regras de progressão em
  `workout_templates (id, personal_id, name, goal, days jsonb, created_at)`. RLS: só o dono.
- A lista "Usar modelo" do aluno mostra os modelos do personal acima dos modelos prontos de
  `lib/templates.ts`.
- **"Aplicar a vários alunos"** (na tela de Alunos): escolher modelo, marcar alunos (com busca e
  filtro por status de adesão), data de início e se a ficha atual do aluno deve ser desativada.
  Cria uma ficha por aluno numa RPC `apply_template(template_id, student_ids[], start_date,
  deactivate_current)` (transação única, `security invoker`, RLS garante que os alunos são do
  personal). Push "Ficha nova" para cada aluno.
- Limite de 50 alunos por aplicação.

### Banco (2)
- `workout_items.progression jsonb not null default '{"type":"double"}'`.
- `workout_templates` + RLS + RPC `apply_template`.
- `session_logs.detail[]` ganha `suggested_kg` por item (sem mudança de esquema; é jsonb).

### Critérios de aceite (2)
- 3×12 com 40 kg num exercício "8-12" de peito → próxima sessão sugere 42,5 kg com 8 reps.
- 3×12, 3×12, 3×10 com 40 kg → sugere 40 kg ("faltou 1 série no topo").
- Ciclo Adaptação 4 + Hipertrofia 6 + Deload 1 a partir de 03/11 → três fichas com inícios em
  03/11, 01/12 e 12/01, cada uma com as séries/reps do preset.
- Aplicar um modelo a 10 alunos cria 10 fichas numa só chamada; falha em um aluno desfaz tudo.

---

## 5. Funcionar sem internet

**Objetivo:** o aluno consegue abrir e fazer o treino com a internet ruim ou caída na academia, e
o registro é enviado quando a conexão volta, sem duplicar.

### O que funciona offline
| Tela | Offline |
|---|---|
| Início do aluno (`/treino`) | Sim, a última versão aberta |
| Execução do treino (`/treino/[dia]`) dos dias da ficha atual | Sim |
| Timers e descanso | Sim (já rodam no aparelho) |
| Concluir treino | Sim: fica na fila e é enviado depois |
| Evolução, avaliações, mensagens, painel do personal | Não: mostram aviso "sem conexão" |

### Cache (service worker, `public/sw.js`)
- **Arquivos estáticos** (`/_next/static/*`, ícones, fontes): cache-first, versionado pelo build.
- **Páginas do aluno** (`/treino` e `/treino/<dia>`): network-first com fallback para o cache.
  Ao abrir `/treino` online, o app pré-carrega em segundo plano as páginas de todos os dias da
  ficha atual (HTML e payload RSC), para que estejam no cache antes de o aluno ir para a academia.
- **Imagens e vídeos dos exercícios** (Storage): cache-first com limite de 60 arquivos (LRU).
- Nada de dados do personal ou de outras telas é guardado.
- Ao sair (logout), o cache de páginas e a fila são apagados.

### Treino em andamento
- O estado da execução (séries marcadas, cargas, resultados dos blocos, horário de início) é salvo
  no aparelho a cada mudança (`localStorage`, chave por dia). Fechar o app ou recarregar não perde
  o treino; ao reabrir, pergunta "Continuar o treino de hoje?".
- O rascunho expira em 12 horas.

### Fila de envio
- "Concluir treino" sem conexão grava a sessão numa fila no IndexedDB e mostra a tela de conclusão
  com "Treino salvo no aparelho. Vamos enviar quando a internet voltar." (o comentário para o
  personal fica desativado offline).
- **Envio:** a página tenta reenviar ao voltar a conexão (`online`), ao abrir o app e a cada
  30 s enquanto houver itens. O envio é feito pela página, com a sessão do usuário (o service
  worker não tem o token). Background Sync é usado onde existir (Android), só para acordar a página.
- **Sem duplicar:** cada sessão ganha um `client_id` (UUID gerado no aparelho). Nova coluna
  `session_logs.client_id uuid unique`; `finish_session` recebe `p_client_id` e, se já existir,
  devolve a sessão existente em vez de criar outra.
- A data do treino é o horário em que o aluno concluiu (gravado no aparelho), não o do envio:
  `finish_session` recebe `p_completed_at` (limitado a no máximo 7 dias no passado).
- Item da fila que falhar 5 vezes com erro do servidor (não de rede) fica marcado com erro e
  aparece no início: "1 treino não foi enviado. Tentar de novo".

### Indicadores
- Faixa discreta no topo quando offline: "Sem internet — seu treino continua salvo no aparelho".
- No início do aluno: "1 treino aguardando envio" enquanto houver fila.

### Apps nativos
- **Android (TWA):** usa o service worker do Chrome; funciona igual ao navegador.
- **iOS (Capacitor, WKWebView):** service worker só funciona com *App-Bound Domains*: adicionar
  `WKAppBoundDomains` com o domínio de produção no `Info.plist` e `limitsNavigationsToAppBoundDomains`
  na configuração do Capacitor. Conferir no aparelho, porque isso também restringe a navegação a
  outros domínios.
- **PWA no iPhone (Safari):** service worker funciona; Background Sync não existe, então vale o
  reenvio ao abrir o app.

### Banco (5)
- `session_logs.client_id uuid unique` (nulo nas sessões antigas).
- `finish_session(..., p_client_id uuid default null, p_completed_at timestamptz default null)`:
  idempotente pelo `client_id`.

### Critérios de aceite (5)
- Abrir `/treino` online, desligar a internet, abrir um dia da ficha, marcar séries e concluir:
  a sessão aparece na fila; ao religar a internet, é enviada uma única vez com o horário real.
- Recarregar a página no meio do treino mantém as séries marcadas.
- Enviar a mesma sessão duas vezes (simulando queda após o envio) não cria dois registros.
- Logout limpa cache de páginas e fila.

---

## 11. Integração com relógios e apps de saúde

**Objetivo:** trazer para o app as atividades e métricas que o aluno já registra no relógio ou no
celular (corridas, passos, frequência cardíaca, sono, peso), para o personal ver a carga total e a
adesão real.

### Situação das plataformas (pesquisado em out/2026; reconferir antes de implementar)
| Fonte | Como acessar | Limitações |
|---|---|---|
| **Apple Saúde (HealthKit)** | Só por app nativo iOS. O app iOS é Capacitor; usar um plugin de saúde para Capacitor (ex.: `@capacitor/health-fitness` ou Capawesome Health) | Precisa da conta Apple Developer e da justificativa de uso de dados de saúde na App Store |
| **Health Connect (Android)** | Só por app nativo Android. O app Android hoje é TWA (Chrome), **sem acesso** ao Health Connect: exigiria migrar o Android para Capacitor, como o iOS | Leitura limitada a 30 dias antes da permissão; no Android 9–13 o usuário pode precisar instalar o Health Connect |
| **Google Fit (API)** | Descontinuada; não usar | Substituída pelo Health Connect |
| **Garmin Connect** | API de servidor (Health/Activity API) com webhooks | Exige aprovação da Garmin; OAuth 1.0a; prazo de aprovação incerto |
| **Strava** | API web com OAuth 2.0 e webhooks; funciona pelo navegador, sem app nativo | Cobre atividades (corrida, bike), não passos/sono. Apps novos têm limite baixo de atletas até a revisão do Strava (conferir os limites atuais). Muitos relógios (Garmin, Coros, Polar, Apple Watch via apps) já sincronizam com o Strava |

### Entrega por fases
**Fase 1 — Strava (web, sem app nativo).** Maior alcance com menor esforço: quem usa Garmin,
Polar, Coros etc. geralmente já sincroniza com o Strava.
- Aluno: "Conectar Strava" em Configurações → OAuth 2.0 → tokens guardados no servidor
  (`health_connections`, criptografados, nunca expostos ao navegador).
- Webhook do Strava (`/api/integrations/strava/webhook`) recebe novas atividades; o servidor busca
  os detalhes e grava em `external_activities`.
- Importa os últimos 30 dias ao conectar.
- Desconectar apaga tokens e, se o aluno escolher, as atividades importadas.

**Fase 2 — Apple Saúde (app iOS).**
- Plugin de saúde no app Capacitor; permissões pedidas na tela "Conectar Apple Saúde" (só aparece
  dentro do app iOS).
- Lê treinos (tipo, duração, distância, calorias, FC média), passos diários, FC de repouso, sono e
  peso. Sincroniza ao abrir o app e no máximo a cada 1 hora; envia ao servidor por
  `/api/integrations/health/sync` (upsert idempotente pelo id do registro no HealthKit).
- Requisito: conta Apple Developer e app publicado (TestFlight serve para teste).

**Fase 3 — Health Connect (Android).** Só depois de decidir migrar o Android de TWA para Capacitor.
Mesmo fluxo da fase 2.

**Fase 4 — Garmin direto (opcional).** Pedir acesso ao programa da Garmin já na fase 1, porque a
aprovação é demorada. Útil para métricas que o Strava não traz (sono, Body Battery, passos).

### Dados
- `health_connections (student_id, provider, external_user_id, access_token_enc, refresh_token_enc,
  expires_at, scopes, connected_at)` — sem leitura pelo navegador; só rotas de servidor com a
  service role.
- `external_activities (id, student_id, provider, external_id, type, started_at, duration_s,
  distance_m, avg_hr, max_hr, calories, elevation_m, raw jsonb)`, `unique (provider, external_id)`.
  RLS: aluno lê as próprias; personal lê as dos seus alunos.
- `health_daily (student_id, date, steps, resting_hr, sleep_min, active_kcal, weight_kg, source)`,
  `primary key (student_id, date, source)`. Mesmas regras de RLS.

### Onde aparece
- **Aluno, `/treino/progresso`:** seção "Atividades" (lista das últimas atividades externas) e
  cartão "Passos e sono da semana" (fase 2).
- **Personal, aba Frequência:** atividades externas aparecem no histórico com o ícone da fonte e
  no heatmap como "extra" (não mudam a adesão nesta versão: a adesão continua medida pelos treinos
  da ficha).
- **Blocos de corrida:** se houver uma corrida externa no mesmo dia de um bloco de corrida da
  ficha, o personal vê as duas lado a lado (prescrito × feito). Sem vínculo automático nesta versão.
- **Peso:** peso da balança/Saúde aparece no gráfico de peso das avaliações como pontos menores,
  separados das avaliações do personal.

### Privacidade (LGPD)
- Consentimento explícito por fonte, com texto do que é lido e para quê; o personal só vê o que o
  aluno conectou.
- Desconectar a qualquer momento; apagar os dados importados junto, se o aluno quiser.
- Dados de saúde não são usados para IA nem compartilhados fora do app.

### Critérios de aceite (11, fase 1)
- Conectar Strava importa as atividades dos últimos 30 dias, sem duplicar ao reconectar.
- Uma corrida nova no Strava aparece no app em até 5 minutos (via webhook).
- O personal vê as atividades do aluno na aba Frequência; outro personal não vê.
- Desconectar remove os tokens; o webhook seguinte daquele atleta é ignorado.

---

## Ordem sugerida
1. **5 (offline)** — melhora o uso diário de todos os alunos e não depende de terceiros.
2. **2a (sugestão de carga)** — usa dados que já existem; depois 2c e 2b.
3. **11 fase 1 (Strava)**; em paralelo, pedir acesso à Garmin. Fases 2 e 3 dependem da publicação
   dos apps nas lojas.
