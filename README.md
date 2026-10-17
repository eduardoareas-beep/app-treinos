# Treino — App de fichas de treino (estilo mFit)

App para **personal trainers** montarem e acompanharem os treinos de clientes.
Dois papéis, cada um no seu próprio aparelho:

- **Personal**: cadastra clientes, monta a biblioteca de exercícios e monta
  fichas (Treino A/B/C → exercícios com séries, reps, carga e descanso).
- **Cliente**: cria a própria conta com um código de convite, vê e executa o
  treino que foi montado pra ele — marca séries, usa o cronômetro de
  descanso, registra a carga usada.

## Stack

- **Next.js 14** (App Router) + **TypeScript**
- **Tailwind CSS** (tema escuro, acento lime)
- **Supabase** (Postgres + Auth + Row Level Security)

---

## 1. Criar o projeto no Supabase

1. Acesse [supabase.com](https://supabase.com) e crie um projeto (plano free serve).
2. Em **Project Settings → API**, copie:
   - **Project URL**
   - a chave **anon / public**
3. Cole no arquivo `.env.local` (na raiz do projeto):

   ```
   NEXT_PUBLIC_SUPABASE_URL=https://SEU-PROJETO.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=sua-anon-public-key
   ```

## 2. Criar as tabelas e as regras de segurança

1. No Supabase, abra **SQL Editor → New query**.
2. Cole **todo** o conteúdo de [`supabase/schema.sql`](supabase/schema.sql) e
   clique em **Run**. Isso cria as tabelas, o gatilho de criação de perfil, a
   função de vínculo por código (`claim_student`) e todas as políticas de RLS.

## 3. (Recomendado para testar) Desligar confirmação de e-mail

Para conseguir logar imediatamente após o cadastro, em
**Authentication → Providers → Email**, desative **"Confirm email"**.
(Em produção, deixe ligado.)

## 4. Rodar

```bash
npm install
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000).

---

## Como usar

1. **Crie uma conta como "Sou personal"** em `/cadastro`.
2. Em **Alunos**, cadastre um cliente — ele ganha um **código** de 6 caracteres.
3. Em **Exercícios**, monte sua biblioteca (botão "Carregar biblioteca" já
   popula ~50 exercícios com fotos reais de demonstração).
4. Abra o cliente → **Nova ficha** → adicione **dias de treino** (A, B, C...)
   e, em cada um, os **exercícios** com séries/reps/carga/descanso.
5. Passe o **código** para o cliente. Ele cria conta em **"Sou aluno"**,
   informa o código (ou vincula depois em `/treino`), e passa a ver e
   executar os treinos pelo próprio celular.

## Estrutura

```
app/
  page.tsx                      # landing (redireciona se já logado)
  login/  cadastro/             # auth (personal e aluno)
  painel/                       # área do personal (guard: role=personal)
    page.tsx                    # resumo
    alunos/                     # lista, detalhe e construtor de ficha
    exercicios/                 # biblioteca
  treino/                       # área do cliente (guard: role=aluno)
    page.tsx                    # lista de treinos + vínculo por código
    [dayId]/                    # execução do treino
components/                     # UI (client components)
lib/
  supabase/{client,server,middleware}.ts
  auth.ts                       # requireUser / requirePersonal / requireAluno
  types.ts
  exercisesSeed.ts  exerciseMedia.ts
supabase/schema.sql              # rode isto no Supabase
middleware.ts                    # renova sessão e protege rotas
public/exercises/                # fotos de demonstração (free-exercise-db, MIT)
```

## Próximos passos (fora do escopo desta fase)

- Avaliação física (peso, medidas, dobras cutâneas) + gráficos de evolução
- Anamnese / PAR-Q
- Agenda de aulas
- Controle financeiro (mensalidades)
- Exportar ficha em PDF
- Modelos de ficha prontos / duplicar ficha
