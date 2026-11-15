# Especificação: ciclo de vida da ficha + risco de churn na tela do aluno

Origem: [critique de UX](#) feita em sessão com o Claude Code sobre o modo personal (duas rodadas:
ciclo de vida de fichas, e sinal de churn na tela do aluno). Seis itens, dois grupos. Nenhum item
muda schema — tudo reaproveita campos/funções que já existem (`workouts.active`, RPC
`apply_template` com `p_deactivate_current`, `lib/churn.ts`, `lib/invites.ts`/`lib/billing.ts`
(`whatsappUrl`/`whatsappLink`)).

Arquivos principais envolvidos: `components/aluno/TreinosTab.tsx`, `components/AlunosClient.tsx`,
`components/AlunoDetail.tsx`, `app/painel/alunos/page.tsx`, `app/painel/alunos/[id]/page.tsx`,
`lib/schedule.ts` (`workoutState`), `lib/churn.ts`.

## Ordem sugerida

| Ordem | Item | Por quê primeiro/depois |
|---|---|---|
| 1 | Item 1 — botão Desativar | Mais isolado, maior alívio imediato pro problema relatado |
| 2 | Item 3 — aviso de múltiplas ativas | Pequeno, usa o mesmo `workoutState()` já lido pra renderizar a lista |
| 3 | Item 2 — perguntar ao criar/aplicar modelo | Depende do item 1 existir (mesma ação de desativar, só disparada em outro momento) |
| 4 | Item 5 — motivo do risco tocável no card | Isolado, só CSS/markup |
| 5 | Item 4 — banner de risco na tela do aluno | Precisa computar `ChurnRisk` no load da página de detalhe (hoje só a lista calcula) |
| 6 | Item 6 — ação de contato sem conta vinculada | Último porque depende de decidir a UX exata do item 4 (o botão de contato pode morar dentro do banner de risco) |

---

## 1. Botão "Desativar" no card da ficha

### Objetivo
Dar ao personal uma saída não destrutiva para uma ficha que não é mais a atual, mas que ele quer
manter como histórico/referência — hoje a única saída visível é excluir.

### Regras
- Desativar só muda `workouts.active` de `true` para `false`. Não apaga nada, não tem efeito em
  cascata.
- Uma ficha desativada continua aparecendo na lista (não soma nem subtrai da listagem), só muda de
  estado: `workoutState()` já retorna `"inativa"` quando `active = false` — o label `STATE_LABEL.inativa`
  ("Inativa") já existe e já é exibido, só nunca é alcançado por ação do usuário hoje.
- Uma ficha desativada some da visão do aluno (`isVisible()`/`currentWorkout()` já filtram por
  `active` — nenhuma mudança necessária aí).
- Desativar uma ficha **não ativa automaticamente nenhuma outra**. Se o personal desativar a única
  ficha ativa do aluno, o aluno fica temporariamente sem ficha corrente — isso é esperado (é o
  mesmo estado de "aluno sem ficha ainda") e não precisa de tratamento especial.
- Reativar: fora do escopo deste item (ver "Fora do escopo").

### Telas
`components/aluno/TreinosTab.tsx`, card de cada ficha (`workouts.map(...)`, hoje só com os botões
Duplicar/Excluir):
- Fichas com `workoutState(workout) !== "inativa"`: mostrar um terceiro botão/ícone "Desativar"
  (ex.: ícone de pause ou arquivo) ao lado de Duplicar e Excluir.
- Fichas já `"inativa"`: esconder o botão Desativar (não faz sentido desativar de novo) — pode
  mostrar só Duplicar/Excluir, ou nenhum, a definir no polish visual.
- Ação: `supabase.from("workouts").update({ active: false }).eq("id", workout.id)`, seguido de
  atualização otimista do estado local (igual ao padrão já usado em `handleDeleteWorkout`).
- Sem diálogo de confirmação (ação reversível e não destrutiva — reativar fica pra depois, mas o
  dado não se perde; não precisa do peso de um `confirm()`).

### Critérios de aceite
- [ ] Clicar em "Desativar" muda o estado da ficha pra "Inativa" na lista sem recarregar a página.
- [ ] A ficha desativada não aparece mais em `/treino` pro aluno (nem no cronograma, nem nos
      lembretes do cron).
- [ ] Dados (dias, itens, histórico de treinos feitos) continuam intactos e acessíveis pela lista.
- [ ] Botão não aparece em fichas já inativas.

### Fora do escopo
- Reativar uma ficha desativada pela UI (hoje só duplicar resolve "voltar a usar algo parecido").
- Qualquer agendamento de desativação futura (ex.: "desativa em tal data").

---

## 2. Perguntar sobre a ficha atual ao criar uma nova

### Objetivo
Evitar que o aluno acumule fichas "ativas" simultâneas sem o personal perceber, sem forçar uma
regra rígida (às vezes o personal *quer* as duas ativas, ex. ficha de academia + ficha de casa).

### Regras
- Dispara **só quando o aluno já tem pelo menos uma ficha com `workoutState() === "ativa"`** no
  momento da ação. Se não há nenhuma ativa, cria direto, sem perguntar nada (comportamento atual).
- Três opções na pergunta, não duas:
  1. **Desativar a(s) atual(is) e criar** — seta `active = false` nas fichas hoje ativas desse
     aluno, depois cria a nova.
  2. **Manter as duas ativas e criar** — comportamento atual (sem pergunta), preservado como opção.
  3. **Cancelar** — não cria nada.
- Vale para os três fluxos que criam ficha pra um único aluno em `TreinosTab.tsx`:
  - `handleNewWorkout` (ficha em branco) — hoje sem nenhuma lógica de desativação; precisa ganhar
    o `update({ active: false })` nas fichas ativas do aluno antes do insert, condicionado à escolha
    do personal.
  - `handleUseTemplate` (modelo pronto, `TEMPLATES` fixo, client-side) — mesma lógica acima, antes
    do insert da ficha.
  - `handleUseMyTemplate` (modelo próprio, via RPC `apply_template`) — **já existe a capacidade no
    banco**: a RPC recebe `p_deactivate_current boolean` e hoje o client chama sempre com `false`
    ([TreinosTab.tsx:56-61](../components/aluno/TreinosTab.tsx#L56)). Só precisa passar o valor que
    vier da escolha do personal em vez do `false` fixo.
- `handleDuplicateWorkout` **não muda** — já tem sua própria lógica cuidadosa (`active: nextStart ?
  workout.active : false`) e não é alvo desta pergunta.

### Dados
Nenhuma mudança de schema. A RPC `apply_template` já aceita o parâmetro — é só parar de fixar
`false`. Os dois fluxos client-side (ficha em branco, modelo pronto) precisam de uma chamada extra:
```ts
if (deactivateCurrent) {
  await supabase.from("workouts").update({ active: false }).eq("student_id", studentId).eq("active", true);
}
```
antes do `insert` da ficha nova, dentro da mesma função.

### Telas
Um diálogo pequeno (reaproveitar o estilo de `confirm`/modal já usado no app, não o `confirm()`
nativo do navegador) com o nome da ficha hoje ativa e as 3 opções acima, disparado antes de
`handleNewWorkout`, `handleUseTemplate` e `handleUseMyTemplate` seguirem adiante — só quando a
checagem de "tem ficha ativa" for verdadeira.

### Critérios de aceite
- [ ] Aluno sem ficha ativa: os três fluxos criam a ficha direto, sem pergunta (sem regressão).
- [ ] Aluno com ficha ativa: os três fluxos perguntam antes de criar.
- [ ] Escolher "Desativar e criar": a ficha antiga vira "Inativa", a nova vira "Ativa".
- [ ] Escolher "Manter as duas": ambas ficam "Ativa" (gera o aviso do item 3).
- [ ] Escolher "Cancelar": nada é criado, nenhuma ficha muda de estado.

### Fora do escopo
- Aplicar a mesma pergunta ao aplicar um modelo em lote para vários alunos de uma vez (fluxo
  separado, fora de `TreinosTab.tsx`) — se esse fluxo também sofre do mesmo problema, é um item à
  parte.

---

## 3. Avisar quando há mais de uma ficha ativa

### Objetivo
Tornar visível um estado que hoje existe silenciosamente — o personal pode ter duas fichas
"Ativa" ao mesmo tempo sem perceber, com `currentWorkout()` escolhendo uma vencedora por baixo dos
panos pro aluno ver.

### Regras
- Calculado no client, por aluno: `workouts.filter(w => workoutState(w) === "ativa").length > 1`.
- Não bloqueia nada — é só informativo. O personal pode ter escolhido deixar duas de propósito
  (ver item 2, opção "manter as duas").

### Telas
`components/aluno/TreinosTab.tsx`, acima da lista de fichas: um aviso discreto (estilo banner
pequeno, não modal) do tipo "Este aluno tem 2 fichas ativas ao mesmo tempo — [nome ficha A] e [nome
ficha B]. Ele vê: [nome da que `currentWorkout()` escolheria]." — isso também educa o personal sobre
qual delas o aluno realmente enxerga, que hoje não é explicado em lugar nenhum.

### Critérios de aceite
- [ ] Aviso aparece só quando há 2+ fichas com estado "Ativa" simultâneo.
- [ ] Aviso nomeia as fichas envolvidas e qual delas o aluno vê.
- [ ] Desativar uma delas (item 1) faz o aviso sumir sem reload.

### Fora do escopo
- Mostrar esse aviso na lista de alunos (`AlunosClient.tsx`) — por ora é um detalhe da tela do
  aluno, não precisa virar um sinal agregado tipo "3 alunos com fichas duplicadas".

---

## 4. Banner de risco (`ChurnRisk`) na tela de detalhe do aluno

### Objetivo
Levar o score e os motivos de risco (hoje só na lista, em `AlunosClient.tsx`) até
`app/painel/alunos/[id]/page.tsx` / `AlunoDetail.tsx`, que hoje não recebe nem calcula isso — é
literalmente o motivo mais provável do personal ter clicado ali, e desaparece na transição.

### Regras
- Reaproveitar `computeChurn()` de `lib/churn.ts` — não duplicar a lógica de score.
- `computeChurn()` precisa dos mesmos insumos que `loadChurn()` já monta para a lista
  (`logs`/`ratings`/`overdueDueDates` dos últimos 31 dias + mensalidades vencidas): a página de
  detalhe do aluno já busca `logs` (últimos 84 dias) e pode reaproveitar esse mesmo array filtrado
  por período, só falta buscar `ratings` (rpe) e `overdueDueDates` (payments em aberto) — hoje
  ausentes em `app/painel/alunos/[id]/page.tsx`.
- Banner só aparece quando `risk.level !== "baixo"` (mesmo corte já usado na lista,
  `showRisk = r && r.level !== "baixo"`).
- Cada motivo (`risk.reasons`) ganha uma ação sugerida mapeada por palavra-chave/categoria do
  motivo, não um texto solto:
  - motivo de mensalidade vencida → botão/link pra aba financeira do aluno (ou pro
    `/painel/financeiro?aluno=...` se existir esse filtro, a confirmar).
  - motivo de inatividade/sumiço (`"X dias sem treinar"`, `"não abre o app há X dias"`) → botão de
    contato (ver item 6).
  - motivo de queda de frequência/adesão baixa/sem ficha → sem ação automática clara; só exibe o
    motivo (o personal decide: ajustar ficha, conversar, etc.).

### Dados
Nenhuma mudança de schema. Mudança é só na função de carregamento da página
(`app/painel/alunos/[id]/page.tsx`): adicionar ao `Promise.all` existente as duas consultas que
`loadChurn()` já faz (ratings de `session_logs.rpe` e `payments` em aberto, filtradas por
`student_id = params.id` em vez de por todos os alunos do personal), e chamar `computeChurn()` com
o resultado — sem passar pela função `loadChurn()` inteira, que é pensada pra todos os alunos de
uma vez.

### Telas
`AlunoDetail.tsx`, logo abaixo do card com nome/avatar/botão de mensagem, antes das abas: um banner
visível (card com fundo de alerta, cor por `risk.level`) com:
- "Risco {score}" + label (`CHURN_INFO[level].label`, já existe).
- Lista dos motivos (`risk.reasons`), cada um com a ação sugerida ao lado quando aplicável.
- Sem dependência de hover/tooltip — tudo em texto visível, resolvendo também o espírito do item 5
  nesta tela (o item 5 abaixo é especificamente sobre o card da *lista*, que é outro lugar).

### Critérios de aceite
- [ ] Abrir um aluno com risco médio/alto mostra o banner, com os mesmos motivos/score que
      apareciam na lista para esse aluno.
- [ ] Aluno com risco baixo ou sem `user_id` vinculado: nenhum banner (mesmo corte de hoje).
- [ ] Cada motivo de mensalidade vencida tem um link funcional pra tela financeira do aluno.
- [ ] Cada motivo de inatividade tem um botão de contato funcional (ver item 6).

### Fora do escopo
- Recalcular o risco em tempo real a cada visita (continua sendo um cálculo por request, como já é
  na lista — sem cache/cron dedicado).
- Histórico de evolução do score de risco ao longo do tempo.

---

## 5. Motivo do risco tocável no card da lista

### Objetivo
O motivo do risco (`r.reasons.join(" · ")`) hoje só existe como atributo `title` do card em
`AlunosClient.tsx` — tooltip nativo não aparece em touch. Precisa virar texto visível.

### Regras
- Mostrar o motivo de **maior peso** (primeiro de `r.reasons`, já vem ordenado por `signals.sort((a,
  b) => b.points - a.points)` em `computeChurn()`) como texto, não os `reasons.join(...)` inteiros —
  no espaço de uma linha de card não cabem todos, e o mais importante já vem primeiro.
- Mantém `title` com a lista completa como grau de melhoria adicional pra quem usa mouse (não
  custa nada deixar), mas não é mais a única forma de ver o motivo.

### Telas
`components/AlunosClient.tsx`, dentro do card de cada aluno (onde hoje `showRisk` já controla a
exibição do `Risco {score}`): trocar o texto fixo `${r.score} · ` por algo como
`Risco {r.score} · {r.reasons[0]}` quando `showRisk`, truncado com `truncate` (classe já usada no
elemento pai) em vez de depender do `title`.
- Com adesão também presente (`a ? ... : ...` na mesma linha), decidir prioridade visual: o motivo
  de risco deveria vencer a informação de adesão quando os dois competem pelo espaço de uma linha
  só — a adesão já está representada separadamente pelo chip de status ao lado.

### Critérios de aceite
- [ ] Em touch (sem mouse), o motivo do risco é visível sem nenhuma interação.
- [ ] O motivo mostrado é o de maior peso, igual ao primeiro item da lista usada no banner do item 4.
- [ ] Texto longo trunca com reticências, não quebra o layout do card.

### Fora do escopo
- Mostrar mais de um motivo no card da lista (fica para a tela de detalhe, item 4).

---

## 6. Ação de contato mesmo sem conta vinculada

### Objetivo
Hoje o botão "Mensagem" em `AlunoDetail.tsx` só aparece se `student.user_id` existir. O aluno que
nunca aceitou o convite (`user_id = null`) — justamente o mais provável de estar sumido/em risco
alto — é o único sem nenhuma ação de contato na tela.

### Regras
- Quando `student.user_id` existe: mantém o botão "Mensagem" atual (chat interno), sem mudança.
- Quando `student.user_id` é `null` e `student.phone` existe: mostrar um botão de WhatsApp no
  mesmo lugar, reaproveitando o helper que **já existe** no código — hoje há dois quase-idênticos,
  `whatsappUrl` ([lib/invites.ts](../lib/invites.ts)) e `whatsappLink`
  ([lib/billing.ts](../lib/billing.ts#L360)). Resolver essa duplicação não é escopo deste item,
  mas o novo botão deve usar **um dos dois existentes**, nunca criar um terceiro.
- Quando não há `user_id` nem `phone`: mostrar o botão desabilitado ou simplesmente omitir — sem
  telefone cadastrado, não há pra onde mandar a ação (o convite por link/QR code já cobre esse caso
  via `InviteCard`, que já está na página).
- Texto da mensagem pré-preenchida: curto, mencionando o nome do personal e perguntando como o
  aluno está — não reaproveitar o texto de convite (`inviteMessage`), que é sobre vincular a conta,
  não sobre reengajamento.

### Telas
`AlunoDetail.tsx`, mesmo local do botão "Mensagem" atual ([AlunoDetail.tsx:93-101](../components/AlunoDetail.tsx#L93)):
substituir o `{student.user_id && (...)}` por uma escolha entre os três estados (mensagem interna /
WhatsApp / nada), mantendo o mesmo estilo visual (`btn-ghost`, mesmo ícone de chat ou um de
WhatsApp).

### Critérios de aceite
- [ ] Aluno com conta vinculada: comportamento idêntico ao de hoje (botão "Mensagem").
- [ ] Aluno sem conta, com telefone: botão de WhatsApp abre a conversa com o número certo e uma
      mensagem pré-preenchida de reengajamento.
- [ ] Aluno sem conta e sem telefone: sem botão quebrado nem link morto.

### Fora do escopo
- Unificar `whatsappUrl`/`whatsappLink` num só helper (fica registrado aqui como dívida técnica
  pequena, não como parte da entrega deste item).
- Enviar a mensagem de WhatsApp automaticamente (cron/automação) — este item é só o botão manual.
