# Especificação: gráficos de adesão, equilíbrio muscular e constância

Escopo: três gráficos que usam dados já registrados, sem tabelas novas.

| # | Gráfico | Para quem | Onde |
|---|---|---|---|
| 1 | Adesão da carteira por semana | Personal | Painel inicial (`/painel`) |
| 2 | Equilíbrio muscular | Personal e aluno | Perfil do aluno → aba Evolução; aluno em `/treino/progresso` |
| 3 | Calendário de constância + sequência | Aluno | `/treino/progresso` (topo) e resumo na tela inicial |

Regras gerais:
- Gráficos em SVG próprio, como o `LineChart` atual (sem biblioteca nova), no tema escuro do app.
- Cores de status iguais às do painel de adesão (`STATUS_INFO`).
- Datas no fuso de São Paulo (`lib/dates.ts`). Semanas de segunda a domingo.
- Tudo calculado no servidor, em funções puras em `lib/charts.ts`, com teste de unidade.
- As consultas novas entram no mesmo `Promise.all` da página (sem nova rodada sequencial).

---

## 1. Adesão da carteira por semana (personal)

**Pergunta que responde:** "minha carteira está treinando mais ou menos do que antes?"

### Cálculo
Para cada uma das **últimas 12 semanas**, no domingo que fecha a semana:
1. Considera os alunos **vinculados** que já existiam naquela data e tinham ficha vigente
   (`currentWorkout(workouts, domingo)`). Alunos "não vinculado" e "sem ficha" ficam de fora.
2. Calcula o status de cada aluno com `computeAdherence(aluno, fichas, agenda, logs, domingo)`,
   a mesma regra do painel de hoje (janela de 30 dias, sumido com 10+ dias sem treinar).
3. Conta quantos alunos ficaram em cada status: em dia, atenção, em risco, sumido.

A semana atual entra como parcial (calculada em "hoje"), com rótulo "esta semana".

### Dados
- Os mesmos de `loadAdherence`, mas com os logs dos últimos **120 dias** (12 semanas + janela de 30
  dias) em vez de 84. Sem consulta extra: só a janela maior.
- Limitação aceita: o app não guarda o histórico de ativação das fichas. Uma ficha desativada hoje
  conta como inexistente no passado, e uma ficha ativa hoje conta só a partir da data de início dela.

### Visual
- **Barras empilhadas** por semana (altura = nº de alunos na semana), cores por status, de baixo
  para cima: em dia, atenção, em risco, sumido.
- **Linha** sobreposta com o **% em dia** (eixo da direita, 0–100%).
- Rótulo do eixo X: data da segunda-feira (`dd/mm`).
- Toque/hover numa semana mostra: "Semana de 06/10 · 8 alunos · 5 em dia (63%), 2 atenção, 1 sumido".
- Texto acima do gráfico com a variação: "% em dia: 63% (↑ 12 pontos em 4 semanas)".

### Estados
- Menos de 2 alunos vinculados com ficha: não mostra o gráfico; mostra "O gráfico aparece quando
  você tiver alunos com ficha ativa".
- Semanas sem nenhum aluno elegível ficam vazias, sem barra.

### Critérios de aceite
- A última barra bate com os contadores de status já exibidos no painel.
- Aluno criado há 3 semanas não aparece nas semanas anteriores.
- O painel continua com uma única rodada de consultas além da sessão.

---

## 2. Equilíbrio muscular (personal e aluno)

**Pergunta que responde:** "o treino está equilibrado entre os grupos musculares?"

### Cálculo
- Séries **feitas** (`session_sets.done = true`) do aluno nas **últimas 4 semanas** (28 dias).
- Cada série é atribuída a um grupo muscular (`MUSCLE_GROUPS`), nesta ordem de prioridade:
  1. `exercises.muscle_group` do `exercise_id` da série;
  2. `workout_items.muscle_group` de um item das fichas do aluno, ou `exercises.muscle_group` de
     um exercício da biblioteca, com o mesmo nome (comparação por `normalizeName`, já usada em
     `lib/progress.ts`);
  3. "Outros".
- "Cardio" e "Corpo inteiro" aparecem, mas ficam fora da comparação de pares abaixo.
- Comparação com as **4 semanas anteriores** (dias 29–56), para mostrar a tendência.

### Pares de equilíbrio
Mostra a proporção entre grupos antagonistas, com alerta quando um lado tem **mais que o dobro**
do outro (e o maior tem pelo menos 8 séries no período, para não alertar com poucos dados):
- Peito × Costas
- Bíceps × Tríceps
- Pernas × Glúteos não entra (não são antagonistas); em vez disso, **Superiores × Inferiores**
  (Peito, Costas, Ombros, Bíceps, Tríceps × Pernas, Glúteos).

Exemplo de alerta: "Peito 24 séries × Costas 9 séries: costas com menos da metade."

### Visual
- **Barras horizontais** por grupo muscular, ordenadas da maior para a menor, com o número de
  séries no fim da barra.
- Marca fina na barra indicando o valor das 4 semanas anteriores (tendência).
- Abaixo, os **pares** como barras divididas (esquerda × direita) e o alerta, se houver.
- Seletor de período: 4 semanas (padrão) e 12 semanas.

### Onde aparece
- **Personal:** perfil do aluno → aba **Evolução**, acima dos gráficos de carga.
- **Aluno:** `/treino/progresso`, seção "Grupos musculares", sem os textos de alerta
  (o aluno vê as barras; o alerta é orientação para o personal).

### Dados
- Personal: `session_sets` do aluno já são carregados no perfil (até 5000 linhas). Falta só a
  biblioteca `exercises (id, muscle_group)` do personal e os `workout_items (name, muscle_group)`
  das fichas do aluno, que entram no mesmo `Promise.all`.
- Aluno: os mesmos dados. Ele já pode ler a biblioteca do próprio personal (política
  `exercises_aluno_select`) e os itens das próprias fichas; nada muda no banco.

### Estados
- Menos de 10 séries no período: "Registre mais treinos para ver o equilíbrio muscular."
- Séries em "Outros" acima de 20% do total: nota "Alguns exercícios estão sem grupo muscular.
  Ajuste na biblioteca de exercícios." (só para o personal, com link para `/painel/exercicios`).

### Critérios de aceite
- A soma das barras é igual ao total de séries feitas no período.
- Exercício da biblioteca com grupo definido nunca cai em "Outros".
- Alerta de par só aparece com o lado maior ≥ 8 séries e razão > 2.

---

## 3. Calendário de constância + sequência (aluno)

**Pergunta que responde:** "estou mantendo a constância?"

### Calendário
- Grade de **26 semanas** (6 meses), colunas = semanas, linhas = dias (seg → dom), igual ao
  heatmap do personal, reaproveitando `buildHeatmap(workouts, schedule, logs, 26)`.
- Estados: feito, perdido (só com dias fixos), extra, planejado, descanso — mesmas cores do
  heatmap da aba Frequência.
- Toque num dia mostra a data e o treino feito ("Qui, 16/10 · Treino B").
- Rolagem horizontal no celular, já posicionada na semana atual.

### Sequência (streak)
Contada em **semanas**, não em dias, porque quem treina 3x por semana não tem dias seguidos:
- **Semana cumprida:** número de dias treinados na semana (dois treinos no mesmo dia contam
  como um) ≥ meta semanal do aluno
  (`students.weekly_target`, padrão 3). Com ficha de dias fixos, a meta da semana é o número de
  treinos planejados naquela semana.
- **Sequência atual:** semanas cumpridas seguidas até a semana passada; a semana atual soma se já
  estiver cumprida, e não quebra a sequência enquanto não terminar.
- **Melhor sequência:** maior sequência nas 26 semanas.

### Visual
- Cartão acima do calendário: "🔥 5 semanas seguidas na meta · melhor: 8".
- Barra da semana atual: "2 de 3 treinos esta semana".
- Na tela inicial do aluno (`/treino`), o cartão "X treinos concluídos nos últimos 7 dias" passa a
  mostrar também a sequência ("· 5 semanas na meta"), com link para `/treino/progresso`.

### Dados
- `session_logs` dos últimos **182 dias** do aluno + fichas e agenda (já carregados na tela de
  progresso ou adicionados ao mesmo `Promise.all`).

### Estados
- Nenhum treino registrado: calendário vazio com "Seu primeiro treino aparece aqui."
- Sem meta definida: usa 3 e mostra "Meta: 3 treinos por semana (seu personal pode ajustar)".

### Critérios de aceite
- O calendário do aluno mostra os mesmos estados do heatmap da aba Frequência nas semanas em comum.
- Semana atual incompleta não zera a sequência.
- Mudar a meta semanal do aluno (aba Frequência) muda o cálculo na próxima carga da página.

---

## Fora do escopo
- Exportar gráficos como imagem.
- Comparar alunos entre si (ranking).
- Gráfico de receita do financeiro (fica para uma próxima rodada).

## Ordem de implementação sugerida
1. `lib/charts.ts` com as funções puras e testes (adesão semanal, equilíbrio, sequência).
2. Componentes SVG: `StackedBarsLine`, `HorizontalBars`, `PairBar`, `ConsistencyCalendar`.
3. Ligar nas três telas e conferir no navegador com as contas de teste.
