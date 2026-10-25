# Especificação: esforço percebido (RPE) e risco de churn por aluno

**Objetivo:** avisar o personal, antes do cancelamento, quais alunos estão perto de desistir. Hoje o
painel mostra a adesão (`lib/adherence.ts`), que só olha frequência. O score de risco junta a
frequência com três sinais que a adesão não vê: esforço alto demais, mensalidade vencida e aluno que
parou de abrir o app.

## 1. Esforço percebido no fim do treino (aluno)

- Na tela "Treino concluído!", acima do comentário: **"Quanto esforço foi esse treino?"**, escala
  de 1 a 10 (Borg CR10), com rótulos nas pontas e no meio: 1–2 "Leve", 5–6 "Moderado",
  9–10 "Máximo".
- **Opcional**: não bloqueia "Voltar ao início". Um toque salva; dá para trocar a nota enquanto a
  tela está aberta.
- Funciona **sem internet**: se o treino ficou na fila do aparelho, a nota vai junto com ele; se o
  treino já chegou mas a nota não, ela fica pendente e é reenviada com a fila.
- Gravada em `session_logs.rpe` (smallint 1–10). O personal vê a nota no histórico (aba Frequência).

## 2. Último acesso ao app (aluno)

- `students.last_seen_at`, atualizado pela função `touch_last_seen()` ao abrir qualquer tela de
  `/treino`. No máximo uma gravação por hora por aluno, para não gerar escrita a cada navegação.
- Alunos sem registro (antes desta versão) não pontuam nesse sinal.

## 3. Score de risco (0–100) — `lib/churn.ts`

Função pura, calculada no servidor junto com a adesão (mesma leva de consultas, sem N+1).
Só vale para alunos **vinculados** (com conta). Cada sinal soma pontos:

| Sinal | Regra | Pontos |
|---|---|---|
| Dias sem treinar | ≥ 14 → 30 · ≥ 10 → 25 · ≥ 7 → 15 · nunca treinou (vinculado há ≥ 7 dias) → 25 | até 30 |
| Queda de frequência | treinos/semana nos últimos 14 dias vs. média das 6 semanas anteriores (base ≥ 1/semana): queda ≥ 60% → 25 · ≥ 40% → 15 · ≥ 25% → 8 | até 25 |
| Adesão baixa (30 dias) | < 50% → 10 · < 80% → 5 | até 10 |
| Sem ficha ativa | vinculado e sem ficha vigente | 15 |
| Esforço alto | média das 3 últimas notas (mín. 2 notas, 30 dias): ≥ 9 → 15 · ≥ 8 → 8 | até 15 |
| Mensalidade vencida | em aberto com vencimento passado: ≥ 15 dias → 20 · ≥ 1 dia → 12 | até 20 |
| Sumiu do app | último acesso: ≥ 14 dias → 15 · ≥ 7 dias → 8 | até 15 |

Total limitado a 100. **Níveis:** alto ≥ 50 · médio 25–49 · baixo < 25.

Os pesos são **heurísticos**: ainda não existe registro de aluno que cancelou para calibrar contra.
Ficam em constantes no topo de `lib/churn.ts` para ajuste.

Cada sinal que pontua gera um **motivo** em texto ("12 dias sem treinar", "mensalidade vencida há
18 dias"), ordenados por peso. O painel mostra os dois principais.

## 4. Onde aparece (personal)

- **Painel:** card no topo, "**N alunos em risco esta semana**" (nível alto), com até 5 nomes,
  score, os dois motivos e o atalho de mensagem. Quando não há ninguém: "Nenhum aluno em risco alto".
  Link "Ver todos" → `/painel/alunos?risco=alto`.
- **Alunos:** chip de filtro "Risco alto" (aceita `?risco=alto` na URL) e ordenação
  "Maior risco de churn". O card do aluno com risco alto ou médio mostra o score.

## Fora do escopo
- Notificação push semanal para o personal com o resumo de risco (próxima etapa, via `cron/daily`).
- Calibrar os pesos com histórico de cancelamentos (precisa registrar a data de saída do aluno).
- Mostrar o RPE ao aluno em gráfico.
