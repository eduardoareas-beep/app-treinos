# Especificação: troca de exercício pelo aluno durante o treino

**Objetivo:** quando o equipamento está ocupado (ou não existe na academia, ou o exercício
incomoda), o aluno troca por um equivalente sem largar o treino e sem esperar resposta do personal.
O personal vê depois o que foi trocado e por quê, e percebe quando um exercício da ficha é trocado
com frequência.

## 1. Aluno: botão "Trocar" no exercício (`components/TreinoExec.tsx`)

- Aparece nos exercícios de musculação **enquanto nenhuma série foi marcada** naquele exercício.
  Blocos com timer (Tabata, AMRAP, corrida…) não têm troca.
- Abre uma folha com:
  1. **Motivo** (chips, um selecionado): "Equipamento ocupado" (padrão), "Não tem na academia",
     "Desconforto".
  2. **Sugestões da IA** (até 3), cada uma com uma linha de motivo ("mesmo padrão de movimento,
     com halteres"). Carregam em segundo plano; sem internet ou com erro, a seção some.
  3. **Do mesmo grupo muscular**: lista da biblioteca do personal, já disponível offline.
- Tocar numa opção aplica a troca. O card passa a mostrar o novo exercício (foto, vídeo, grupo) e a
  faixa "Substituindo **Leg press** · Desfazer". Séries e repetições prescritas continuam; a carga
  "alvo" da ficha some (era do outro exercício).
- **Pré-preenchimento:** se o aluno já fez o substituto antes, as séries vêm com a última carga e a
  sugestão de progressão daquele exercício (busca on-line); senão a carga fica em branco.
- "Desfazer" volta ao exercício original com o pré-preenchimento original.
- A troca vale **só para este treino**; a ficha não muda. Ela sobrevive ao rascunho salvo no
  aparelho (fechar e reabrir o app).

## 2. Candidatos (`lib/swap.ts`, função pura, testada)

- Biblioteca do personal (o aluno já tem leitura pelo RLS `exercises_aluno_select`).
- Mesmo grupo muscular do item (ou do exercício da biblioteca ligado a ele). Pernas ↔ Glúteos
  contam como relacionados quando o grupo tem menos de 3 opções.
- Exclui o próprio exercício e os outros exercícios do mesmo dia.
- Ordem: nome com termos em comum com o original primeiro ("Supino reto" → "Supino inclinado"),
  depois alfabética.

## 3. IA (`POST /api/ai/substitute`)

- Entrada: `itemId`, `reason`. O servidor confere pelo RLS que o item é de uma ficha do aluno logado.
- Contexto enviado: o exercício original, o motivo, a lista de candidatos (id | nome | grupo) e, se
  houver, **lesões/restrições da anamnese** (lidas com a chave de serviço, sem nome nem contato).
  Com "Desconforto", a IA prioriza variações que reduzem a carga na região.
- Saída: até 3 `exercise_id` **da lista** (o servidor descarta qualquer id fora dela) + motivo de até
  80 caracteres. Modelo de texto atual, esforço de raciocínio baixo (latência).
- Limite: **15 trocas com IA por aluno em 24 h**, contado em `ai_usage` (feature
  `substitute_exercise`, nova coluna `student_id`). Não consome a cota de geração/importação do
  personal.

## 4. Registro

- Séries gravadas no `session_sets` com o `exercise_id`/nome **do substituto** (o histórico e a
  progressão de carga ficam no exercício que foi feito de fato).
- No `detail` do treino, o item ganha `swapped_from` (nome original), `swap_reason` e `swap_source`
  (`ia` | `lista`). Sem mudança em `session_logs`.

## 5. Personal (`components/aluno/FrequenciaTab.tsx`)

- Histórico: a linha do treino mostra "· 1 troca"; aberta, mostra "Leg press → Agachamento hack
  (equipamento ocupado)". Troca por **desconforto** aparece em destaque.
- Card **"Trocas nos últimos 30 dias"** quando houver alguma: por exercício original, quantas vezes
  e os motivos. Serve de sinal para ajustar a ficha (ex.: "Leg press trocado 4× — sempre ocupado").

## Fora do escopo
- Trocar o exercício na ficha de forma permanente pelo aluno.
- Aviso push para o personal a cada troca por desconforto (próxima etapa).
- Recorde pessoal no exercício substituto (o maior valor histórico não é carregado para ele).
