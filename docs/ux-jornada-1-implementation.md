# UX — Jornada 1 do Personal Trainer

## Objetivo

Reduzir a distância entre cadastrar um aluno e deixá-lo pronto para começar a treinar, reaproveitando os fluxos existentes de fichas, modelos e convites.

## Alterações implementadas

### 1. Cadastro leva diretamente ao perfil do aluno

Arquivo: `components/AlunosClient.tsx`

- Após o `insert` bem-sucedido em `students`, o aplicativo navega para `/painel/alunos/{id}`.
- O botão deixa explícito o resultado esperado: **Salvar e configurar aluno**.
- Os campos receberam associações `label`/`id`, limite de caracteres no nome e objetivo e atributos de autocomplete para e-mail e telefone.
- Em caso de erro no Supabase, o usuário permanece no formulário e vê a mensagem existente.

### 2. Guia contextual de próximos passos

Arquivo: `components/AlunoDetail.tsx`

- Para alunos sem ficha ou ainda não vinculados, é exibido um guia com duas etapas: criar a ficha e convidar o aluno.
- Cada etapa indica visualmente se já foi concluída.
- Os atalhos levam às áreas correspondentes do perfil, sem criar novos fluxos paralelos.
- O convite continua usando `InviteCard`; a criação da ficha continua usando `TreinosTab`, que já oferece modelos prontos, modelos do personal e criação em branco.

### 3. Testes E2E atualizados

Arquivo: `e2e/painel-alunos.spec.ts`

- O teste de cadastro agora valida o redirecionamento para o perfil.
- O teste do perfil verifica o guia, a área de fichas e o código de convite.
- O teste de busca retorna à listagem depois do cadastro, refletindo o novo fluxo.

## Critérios de aceite

1. Ao salvar um aluno válido, o personal chega ao perfil recém-criado.
2. O perfil novo mostra as etapas de ficha e convite.
3. O atalho de ficha leva à área de fichas, onde o personal pode escolher modelo ou ficha em branco.
4. O atalho de convite leva ao cartão de convite existente.
5. Alunos com ficha e conta vinculada não veem o guia incompleto.
6. Falhas no cadastro não provocam navegação e preservam o formulário para correção.
