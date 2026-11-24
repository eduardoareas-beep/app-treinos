# UX — Duplicar dia de treino

## Objetivo
Reduzir o trabalho repetitivo do personal trainer ao montar fichas com dias que compartilham exercícios e parâmetros.

## Comportamento
- Cada cartão de dia apresenta a ação **Duplicar dia de treino**.
- A ação cria um novo dia na mesma ficha, com nova letra/identificador e posição ao final da sequência.
- Copia os exercícios e seus parâmetros: exercício/catálogo, nome, grupo muscular, mídias, séries, repetições, carga, descanso, observações, tipo, configuração e progressão.
- Os novos exercícios recebem novos IDs gerados pelo banco; a cópia é independente da origem.
- O título recebe o sufixo "(cópia)" para evitar confusão visual.
- Se a cópia dos exercícios falhar, o novo dia é removido para evitar deixar uma duplicação incompleta.
- A programação semanal/rotação não é alterada automaticamente: o personal decide se deseja associar o novo dia ao calendário.

## Critérios de aceite
1. Duplicar um dia vazio cria outro dia sem exercícios.
2. Duplicar um dia preenchido replica todos os exercícios na mesma ordem e com os mesmos parâmetros.
3. Editar ou excluir um exercício na cópia não altera o dia original.
4. A operação exibe estado de processamento e feedback de sucesso/erro.
5. Falha ao inserir os exercícios remove o dia criado nessa tentativa.

## Teste E2E
Foi adicionado um cenário em `e2e/ficha.spec.ts` cobrindo a duplicação de um dia vazio e a criação do próximo dia. O teste requer as variáveis e o ambiente Supabase de E2E configurados.
