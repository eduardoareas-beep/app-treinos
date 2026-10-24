# Especificação: avaliação completa (item 6) e treinos além de musculação (item 9)

Origem: itens de prioridade média da comparação com o Welltrainer.

## Item 6 — Avaliação mais completa e visível para o aluno

### Protocolos de dobras cutâneas
O personal escolhe o protocolo na avaliação. O app mostra só as dobras que o protocolo usa
(de acordo com o sexo do aluno) e calcula o % de gordura pela fórmula de Siri
(`%G = 495 / D − 450`).

| Protocolo | Homens | Mulheres | Densidade (D) |
|---|---|---|---|
| Jackson & Pollock 7 dobras (1978) | peitoral, axilar média, tríceps, subescapular, abdominal, supra-ilíaca, coxa | iguais | H: 1,112 − 0,00043499·S + 0,00000055·S² − 0,00028826·idade · M: 1,097 − 0,00046971·S + 0,00000056·S² − 0,00012828·idade |
| Jackson & Pollock 3 dobras | peitoral, abdominal, coxa | tríceps, supra-ilíaca, coxa | H: 1,10938 − 0,0008267·S + 0,0000016·S² − 0,0002574·idade · M: 1,0994921 − 0,0009929·S + 0,0000023·S² − 0,0001392·idade |
| Guedes (universitários, 17–30 anos) | tríceps, supra-ilíaca, abdominal | coxa, supra-ilíaca, subescapular | H: 1,1714 − 0,0671·log10(S) · M: 1,1665 − 0,0706·log10(S) |
| Petroski 1995 (sul do Brasil, 18–61 anos) | subescapular, tríceps, supra-ilíaca, panturrilha medial | axilar média, supra-ilíaca, coxa, panturrilha medial | H: 1,10726863 − 0,00081201·S + 0,00000212·S² − 0,00041761·idade · M: 1,19547130 − 0,07513507·log10(S) − 0,00041072·idade |

Nova dobra: panturrilha medial (`fold_calf`). Coluna `protocol` guarda o protocolo usado.

### Bioimpedância
Valores digitados da balança: % de gordura, massa muscular (kg), água corporal (%), gordura
visceral (nível), taxa metabólica basal (kcal) e idade metabólica. O % de gordura da balança
pode ser usado como % oficial da avaliação.

### VO2máx
Valor informado direto (ergoespirometria ou outro teste) ou calculado pelo teste de Cooper de
12 minutos: `VO2 = (distância em metros − 504,9) / 44,73` (ml/kg/min). Sem classificação
automática por faixa: as tabelas variam por idade e fonte, então o personal interpreta.

### Avaliação postural
Checklist dos desvios mais comuns, cada um com grau (leve, moderado, acentuado):
anteriorização da cabeça, ombros protusos, desnível de ombros, hipercifose torácica,
hiperlordose lombar, retificação lombar, escoliose, desnível pélvico, joelho valgo,
joelho varo, hiperextensão de joelho, pé plano, pé cavo. Mais observações livres.
Guardado em `posture` (jsonb `{desvio: grau}`) e `posture_notes`.

### O aluno vê as próprias avaliações
- Nova política de RLS: o aluno lê (só leitura) as avaliações do próprio cadastro.
- Nova tela `/treino/avaliacoes` ("Minhas avaliações"): resumo da última avaliação, gráficos
  (peso, % de gordura, cintura, massa muscular, VO2) e histórico com fotos, bioimpedância,
  VO2 e postura.
- Link na tela inicial do aluno, ao lado de "Evolução".

## Item 9 — Treinos além de musculação

Cada item da ficha passa a ter um tipo (`kind`) e uma configuração (`config` jsonb).
Musculação continua igual (padrão).

| Tipo | Configuração | Na execução |
|---|---|---|
| Tabata | trabalho (s), descanso (s), rounds | Timer alternando trabalho/descanso, contador de rounds |
| AMRAP | duração (min) | Contagem regressiva + botão "+1 round"; registra rounds |
| EMOM | duração (min), intervalo (s) | Um intervalo por vez, contagem regressiva e número do minuto |
| For Time | limite (min) | Cronômetro crescente até "Terminei" ou o limite; registra o tempo |
| Corrida contínua | duração (min), zona | Contagem regressiva com a zona |
| Corrida intervalada (tiros) | aquecimento (min), tiros, distância (m) ou tempo (s) por tiro, zona, descanso (s), desaquecimento (min) | Fases em sequência: aquecimento, tiro, descanso … desaquecimento |

- Os movimentos do bloco (ex.: "10 burpees, 15 kettlebell swings") ficam na observação.
- Zonas de corrida Z1–Z5 com descrição por % da FC máxima.
- Timers usam horário de término (não param com a tela em segundo plano), apitam e vibram nas
  trocas de fase e pedem para manter a tela acesa.
- Cada bloco conta como 1 item no progresso do treino. O resultado (rounds, tempo, tiros
  feitos) vai no registro da sessão (`detail.result`) e aparece para o personal.
- Ficha: "Adicionar" ganha a escolha do tipo; duplicar ficha e PDF levam tipo e configuração.
