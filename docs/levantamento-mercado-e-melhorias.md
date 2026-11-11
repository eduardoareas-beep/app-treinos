# Levantamento de mercado e melhorias propostas

Data: 25/10/2026. Estado do app: `main` + PR #16 (tema claro/escuro).

## Como ler
- **Mercado:** comparativos de 2026 sobre apps de personal trainer (Trainerize, TrueCoach, Everfit,
  TrainHeroic, Hevy Coach, FitBudd, My PT Hub, HubFit…) e de treino individual (Hevy, Strong, Fitbod,
  JEFIT), mais o MFIT Personal (principal concorrente brasileiro).
- **Limites das fontes:** a maioria é blog de fornecedor concorrente (Coachway, QuickCoach, Greater…),
  não neutra. Muitos itens vêm como "não informado". Preços mudam: reconferir antes de decidir.
  **Tecnofit Treino e Nuvem Treino: não achei dados utilizáveis**, então ficam fora da comparação.
- **Seu app:** o inventário vem do código e das specs em `docs/`, não de suposição. Onde não achei
  no código, digo "não encontrei".

## 1. O que o app já tem (no nível do mercado ou acima)
| Área | Já existe |
|---|---|
| Prescrição | Ficha A/B/C, biblioteca com fotos, modelos do personal aplicados em lote, ciclos (periodização), blocos com timer (tabata, AMRAP, EMOM…), impressão/PDF |
| IA | Gerar ficha com IA, importar ficha de foto/PDF/Excel, trocar exercício com sugestão da IA |
| Execução do aluno | Marcar séries, timer de descanso, carga por série, sugestão automática de carga, recorde ("Novo recorde!") e 1RM estimado, RPE, **funciona sem internet** |
| Acompanhamento | Adesão semanal, equilíbrio muscular, constância/sequência, risco de churn |
| Avaliação | Anamnese, dobras (protocolos), bioimpedância, VO2máx, postural, fotos de progresso |
| Relação | Chat individual e em grupo, push, lembretes diários, agenda, financeiro manual |
| Plataforma | PWA + APK Android, tema claro/escuro (PR #16), mostrar senha |

Diferenciais reais frente ao mercado: IA que **importa fichas antigas** (ninguém da lista destaca isso),
**offline**, risco de churn embutido e foco em português/Brasil (Trainerize, Everfit e TrueCoach só em
inglês e cobram em dólar).

## 2. O que o mercado tem e o app ainda não
Marcado por **quem tem** e pelo **peso para o seu público** (personal autônomo no Brasil).

| Feature | Quem tem | Estado no app | Valor |
|---|---|---|---|
| **Cobrança integrada** (Pix/cartão, recorrência) | TrueCoach, Everfit (add-on), MFIT (Carteira), My PT Hub | Só controle manual (`payments.paid`). Spec pronta (Asaas), não construída | **Alto** |
| **Nutrição**: plano alimentar, diário, base de alimentos | Trainerize (add-on), PT Distinction, Everfit (add-on), Coachway | Nada | **Alto** (é o que mais se pede a quem treina) |
| **Hábitos** (água, sono, passos) com sequência e medalhas | Trainerize, Everfit, PT Distinction, HubFit | Nada. Há sequência só de treino | Médio-alto |
| **Check-in recorrente** (formulário semanal: peso, fotos, humor) | Coachway, FitBudd, HubFit, QuickCoach | Não encontrei. Há anamnese e avaliação, mas não rotina semanal | **Alto** |
| **Automações** (mensagens e fluxos por gatilho) | Trainerize, Everfit (Autoflow) | Só push diário fixo (`cron/daily`) | Alto |
| **Biblioteca grande com vídeo** (400 a 1.800 exercícios) | Trainerize, TrueCoach, Fitbod (1.600), JEFIT (1.400) | ~75 exercícios no seed e 98 imagens | **Alto** (primeira dor do personal novo) |
| **Wearables** (Apple Health, Garmin, Fitbit) | Trainerize, Fitbod, Strong | Adiado de propósito (spec `progressao-offline-saude`) | Médio |
| **Desafios e ranking**, comunidade | Trainerize, HubFit, Hevy, Kahunas | Só grupos de chat | Médio |
| **Videochamada** dentro do app | Trainerize, FitBudd | Nada | Baixo-médio (WhatsApp/Meet resolvem) |
| **App com a marca do personal** (white-label) | Trainerize, TrueCoach, Everfit, My PT Hub | Nada | Médio (vende plano premium) |
| **Aulas em grupo / ao vivo** | FitSW, Trainerize | Nada | Baixo |
| **Venda de planos/produtos digitais** | Everfit (On-Demand), Trainero | Nada | Médio |
| **Registro ultrarrápido + relógio** | Strong, Hevy (logging), JEFIT | Sem app de relógio | Baixo-médio |
| **Calculadora de anilhas**, exportar CSV | Strong, Hevy | Não encontrei | Baixo (barato de fazer) |
| **Compartilhar treino / feed social** | Hevy | Nada | Baixo |
| **Programação algorítmica por fadiga muscular** | Fitbod, Hevy Trainer | Tem sugestão de carga e IA, não por fadiga | Baixo |

## 3. Melhorias propostas que **não** vêm da comparação com o mercado
Vêm de olhar o próprio app e do que costuma dar problema em produto como este.

### Confiança e proteção (o app guarda dado de saúde)
1. **LGPD de verdade:** consentimento registrado para anamnese, fotos e avaliações; aluno pode
   **exportar e apagar** os próprios dados; política de privacidade e termos no cadastro. Hoje as
   fotos de progresso e a anamnese são dado sensível sem fluxo de consentimento que eu tenha encontrado.
2. **Segurança:** limite de tentativas no login, verificação de e-mail ligada em produção (o README
   manda desligar para testar), revisão das políticas RLS por um teste automatizado, e backup/restauração
   do Supabase testado de fato.
3. **Auditoria simples:** quem alterou ficha, exclusão de aluno, mudança de pagamento.

### Qualidade e operação
4. **Monitoramento de erros** (ex.: Sentry) e logs das rotas de IA e cron. Hoje uma falha no celular
   do aluno só aparece quando ele reclama.
5. **Testes de ponta a ponta** do fluxo crítico (login → abrir treino → marcar séries → concluir,
   inclusive offline). Há testes unitários em `lib/`, mas nada que prove a tela funcionando.
6. **CI com build, tipos e testes** no PR (hoje só o deploy da Vercel roda).
7. **Custo e limite da IA:** painel de uso por personal (existe `ai_usage`, falta mostrar/limitar).

### Primeiro uso e crescimento
8. **Onboarding do personal:** checklist "cadastre 1 aluno → monte 1 ficha → convide", telas vazias
   com ação, ficha de exemplo pronta. O maior corte de produto novo é antes de ver valor.
9. **Importar alunos** de planilha (e migrar do MFIT), pois quem tem 30 alunos não recadastra à mão.
10. **Convite por link/WhatsApp** em vez de código de 6 caracteres digitado.
11. **Painel de métricas do produto:** ativação, retenção semana a semana, treinos concluídos por
    personal. Sem isso as prioridades acima ficam no feeling.

### Valor percebido e retenção
12. **Devolutiva mensal automática ao aluno** (PDF/imagem: treinos feitos, cargas que subiram,
    medidas, fotos antes/depois), com a marca do personal. Justifica a mensalidade e é compartilhável.
13. **Ações de um toque para aluno em risco:** o churn já existe; falta o botão "mandar mensagem
    sugerida" e acompanhar se o aluno voltou.
14. **Inadimplência:** lembrete de cobrança por mensagem e bloqueio opcional após atraso (depende da
    cobrança integrada).
15. **Agenda para o aluno:** confirmar, remarcar e receber lembrete da aula (hoje a agenda é
    visão do personal).

### Experiência
16. **Acessibilidade:** tamanho de fonte ajustável, conferir rótulos para leitor de tela, áreas de
    toque de 44 px (já feito na senha), contraste do tema claro verificado ponta a ponta.
17. **Execução do treino:** manter tela ligada em todo o treino (hoje só nos blocos com timer),
    avanço automático para o próximo exercício, desfazer série marcada sem querer.
18. **Feedback de execução por vídeo:** aluno envia 15 s, personal comenta. Ideia própria, não
    confirmada em concorrente.
19. **App nas lojas:** o APK existe, mas publicar na Play Store/App Store reduz o atrito de
    "adicionar à tela inicial" (no iPhone é o que libera o push).

### Escala e custo
20. **Paginação e cache nas listas** (alunos, mensagens, histórico) antes de ter personal com
    centenas de alunos; revisar o volume de `session_sets`.
21. **Equipe/estúdio:** mais de um treinador por conta, com permissões. Abre o mercado de academia.

## 4. Priorização sugerida
Critério: efeito em **receita/retenção** × esforço, e dependência.

| Ordem | Item | Por quê |
|---|---|---|
| 1 | Cobrança integrada (2) + inadimplência (14) | Spec pronta; tira o personal do controle manual e gera receita recorrente |
| 2 | Check-in semanal + devolutiva mensal (2, 12) | Reaproveita avaliações e fotos; é o que mais segura aluno |
| 3 | Biblioteca de exercícios maior, com vídeo (2) | Primeira barreira de quem chega; conteúdo, pouco código |
| 4 | Onboarding + importar alunos + convite por link (8–10) | Converte novo personal em ativo |
| 5 | Confiança: LGPD, monitoramento, E2E, CI (1–6) | Pré-requisito para vender com segurança; dá para ir em paralelo |
| 6 | Nutrição e hábitos (2) | Alto valor, mas grande; fazer depois do núcleo acima |
| 7 | Automações (2) | Fica mais útil quando já há check-in, cobrança e hábitos para disparar |
| 8 | Wearables, desafios, white-label, vídeo (2) | Diferenciais de segunda onda |

## Fontes
- [Best Personal Trainer Apps 2026 (Coachway)](https://coachway.io/articles/best-apps-for-personal-trainers/)
- [Best Coaching App for Personal Trainers 2026 (QuickCoach)](https://www.quickcoach.fit/best-coaching-app-personal-trainers-2026.html)
- [Hevy vs Strong vs Fitbod vs Jefit (SensAI)](https://www.sensai.fit/blog/hevy-vs-strong-vs-fitbod-vs-jefit)
- [Best Workout Tracker Apps 2026 (Fitbod)](https://fitbod.me/blog/best-workout-tracker-apps-for-2026/)
- [Trainerize features](https://trainerize.com/features) e [Trainerize Review 2026](https://www.promealplan.com/en/blog/trainerize-review-2026)
- [MFIT Personal na App Store](https://apps.apple.com/BR/app/id1283273690)
- Specs internas: `docs/specs-trainerize.md`, `specs-welltrainer-alta.md`, `specs-progressao-offline-saude.md`
