# Benchmark de usabilidade e features (24/12/2026)

## Método e limites

- **UX:** revisão heurística do código das telas. Não houve teste na interface rodando, teste com usuários nem analytics de uso.
- **Mercado:** páginas de fornecedores e comparativos. Vários são escritos por concorrentes (Everfit, Nexur, Coachway), então trate como indicativo. Preços e recursos mudam.
- **Impacto e esforço:** estimativas minhas, a validar. Esforço: P ≤ 2 dias, M ≤ 2 semanas, G > 2 semanas.

## 1. Onde o app já está no padrão

Séries pré-preenchidas com a última vez, sugestão de carga por regra de progressão, recorde e 1RM estimado, timer de descanso, AMRAP/Tabata, troca de exercício, RPE, offline com rascunho e fila, check-in semanal, devolutiva mensal, risco de churn, automações, cobrança Pix/cartão e geração e importação de fichas com IA.

O diferencial defensável é a combinação **risco de churn + automação + cobrança**. O gap está na experiência de execução e na mídia.

## 2. Usabilidade: correções

| # | Achado (verificado no código) | Referência | Correção | Esforço |
|---|---|---|---|---|
| U1 | "Concluir treino" grava sem confirmação, mesmo com 0 séries (`TreinoExec.tsx`, `handleFinish`) | Nielsen nº 5, prevenção de erro | Com séries pendentes, confirmar ("Faltam 7 de 18"). Com 0, desabilitar | P |
| U2 | Check-ins e Automações não estão no menu mobile do personal (`SideNav.tsx`, `DESKTOP_ONLY_ITEMS`) | Acesso às funções principais no mobile | 5 abas: Hoje, Alunos, Mensagens, Agenda, Mais | P |
| U3 | Barra inferior do personal com 6 itens e rótulo de 10 px | Material 3: 3 a 5 destinos; Apple HIG: até 5 no iPhone | Resolvido junto com U2; rótulo ≥ 11 px | P |
| U4 | Descanso ocupa a tela inteira: não dá para ver nem editar a próxima série | Hevy e Strong usam timer não bloqueante | Barra fixa com contagem, +15 s e pular; tela cheia opcional | P |
| U5 | RPE em 10 botões numa linha, cerca de 27 px de largura em tela de 390 px | Passa no WCAG 2.2 AA (24 px), fica abaixo de Apple (44 pt) e Material (48 dp) | 2 linhas de 5, ou 5 âncoras (Leve a Máximo) | P |
| U6 | Home do aluno repete a navegação: 3 a 4 botões dentro do card de sequência | Nielsen nº 8, design minimalista | Card só com a sequência; "Meu mês" como card próprio | P |
| U7 | Check-in só aparece quando pendente, sem entrada fixa | Nielsen nº 6, reconhecer em vez de lembrar | Histórico de check-ins dentro de Progresso | P |
| U8 | Cabeçalho mobile com 4 ícones, inclusive "Sair" ao lado de ações frequentes | Ação rara não compete com frequente | Mover tema e sair para Configurações | P |

U1, U4 e U5 afetam o momento de maior frequência: o registro do treino.

## 3. Features: gap contra o mercado

| Feature | Referência | Situação no app | Impacto | Esforço |
|---|---|---|---|---|
| Vídeo de execução | MFIT anuncia mais de 1.800 vídeos | 459 exercícios no catálogo, **0 com vídeo** | Alto | M a G (licença) |
| Superset e bi-set estruturados | Everfit, Trainerize, TrueCoach, Hevy | Só como texto em observações | Alto | M |
| Tipos de série (aquecimento, drop, falha) | Hevy, Strong | Não existe; aquecimento distorce volume e progressão | Médio | M |
| WhatsApp como canal de retenção | MFIT aciona o aluno pelo WhatsApp na área de retenção | Há links `wa.me` pontuais; automações saem por chat e push | Alto | P (link) / G (API oficial) |
| Calculadora de anilhas e de aquecimento | Hevy, Strong | Não existe | Médio | P |
| Hábitos (água, sono, passos) | Everfit, Trainerize | Não existe | Médio | M |
| Desafios e ranking entre alunos | Trainerize, Everfit | Não existe; há grupos no chat | Médio | M |
| Wearables (Health Connect, Apple Health) | Apps de referência internacionais | Não existe; exige app nativo | Médio | G |
| Nutrição | Everfit, Trainerize, Nexur | Não existe | Incerto | G |
| Página de vendas do personal | MFIT | Não existe | Médio | M |

**Não recomendo nutrição agora:** esforço alto, concorrência madura e, no Brasil, prescrição de dieta é atribuição de nutricionista.

## 4. Ideias para diferenciar

1. **Fila do dia do personal.** A home vira uma lista priorizada de ações (aluno em risco, check-in sem resposta, ficha vencendo, cobrança atrasada), cada uma resolvida em um toque. Os dados já existem; é o item com melhor relação valor/esforço.
2. **Receita em risco.** Cruzar score de churn com o valor da assinatura: "R$ 840/mês em alunos de risco alto". Fala a língua do negócio e usa `computeChurn` e `subscriptions`.
3. **Modo "tenho 30 minutos".** O aluno informa o tempo e o app prioriza os compostos e sugere bi-sets, dentro do que o personal permitir. Depende do superset estruturado.
4. **Alerta de dor.** Comentário pós-treino ou motivo de troca que mencione dor vira alerta com o histórico do exercício. Sinaliza para o personal; não diagnostica.
5. **Card de evolução compartilhável** com a marca do personal, sem peso nem foto por padrão (mesma regra da spec de devolutiva). Canal de aquisição.

## 5. Roadmap sugerido

| Onda | Itens | Métrica de sucesso |
|---|---|---|
| 1 (1 sprint) | U1, U2/U3, U4, U5, calculadora de anilhas | % de treinos concluídos com todas as séries; % com RPE |
| 2 | Fila do dia, receita em risco, WhatsApp 1 toque | Tempo até contato com aluno em risco; retenção em 30 dias |
| 3 | Superset, tipos de série, vídeo nos 100 exercícios mais prescritos | Treinos por aluno por semana; dúvidas de execução no chat |

Antes da onda 1, registrar a linha de base: hoje não há instrumentação de produto identificada, e sem ela o efeito das mudanças não é mensurável.

## Fontes

- https://blog.everfit.io/everfit-vs-trainerize-vs-truecoach
- https://coachway.io/articles/everfit-vs-trainerize-vs-truecoach-comparison/
- https://www.hevyapp.com/compare/strong/
- https://www.hevyapp.com/features/
- https://www.mfitpersonal.com.br/
- https://blog.mfitpersonal.com.br/mfit-personal-vale-a-pena/
- https://aplicativonexur.com.br/melhores-aplicativos-para-personal-trainer/
- https://coachpilot.com.br/blog/melhores-aplicativos-para-personal-trainer
