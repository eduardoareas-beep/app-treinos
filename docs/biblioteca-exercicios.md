# Biblioteca global de exercícios

Implementa a seção 3 de `docs/specs-proximas-features.md`.

## Como funciona

- `exercise_catalog` (global, somente leitura): nome em português, apelidos, grupo, secundários, equipamento,
  nível, mecânica, instruções, imagens, vídeo, `source`, `license`, `reviewed`. Só linhas `reviewed = true`
  são visíveis (RLS `select` para logados; sem política de escrita, então só a service role grava).
- Busca: função `search_exercise_catalog(q, grupo, equipamento, nível, limite, offset)`. Normaliza sem acento
  (`norm_text`, IMMUTABLE, sem depender de `unaccent`), procura nome + apelidos com `pg_trgm`
  (`search_text` mantido por trigger, índice GIN) e tolera erro leve de digitação (`word_similarity ≥ 0.45`).
- **Usar sem copiar:** o item da ficha (`workout_items`) já guarda nome e mídia de forma desnormalizada. Item do
  catálogo entra com `catalog_id`, `exercise_id = null` e a foto do catálogo. O aluno lê só o item (nada novo na RLS),
  e fichas antigas (`exercise_id`) abrem como antes. Nenhuma linha é criada em `exercises` ao "usar".
- **Personalizar:** cria uma linha em `exercises` do personal que clicou, com `catalog_id`. Não afeta mais ninguém.
- **Vídeo próprio:** "Enviar meu vídeo" sobe um MP4 (≤ 3 MB, ≤ 10 s, validado no aparelho e no bucket) para o bucket
  privado `exercise-media` e grava a URL assinada em `exercises.media_url`. `ExerciseDemo` só baixa o vídeo
  depois do toque em "Tocar vídeo" (sem `preload`), em qualquer conexão.
- **Denúncia:** "Exercício errado?" grava em `exercise_reports` (fila de revisão, lida pelo servidor).

## Rodar

1. Aplicar o final de `supabase/schema.sql` (bloco "BIBLIOTECA GLOBAL DE EXERCÍCIOS") no SQL Editor. É idempotente.
2. Publicar o catálogo (precisa de `SUPABASE_SERVICE_ROLE_KEY` em `.env.local`):

```bash
npm run catalog:import -- --dry-run   # só conta
npm run catalog:import                # upsert por (source, source_id) + liga o seed antigo
```

3. Regenerar o arquivo a partir das traduções (`data/catalog/pt/*.txt`) e da base de origem:

```bash
npm run catalog:build                 # monta data/catalog/catalog.json e lista problemas
npm run catalog:build -- --images     # também baixa/reduz fotos que faltam (rede + sips do macOS)
```

`reviewed` só é `true` para linha que passa em `validateCatalogRow` (`lib/exerciseCatalog.ts`): nome PT, grupo válido,
equipamento definido, instruções de 60–800 caracteres sem inglês, imagem, `source` e `license`.

## Licença das fontes (confirmada em 25/10/2026)

| Fonte | Licença | O que usamos |
|---|---|---|
| `yuhonas/free-exercise-db` | Unlicense (domínio público; GitHub reporta `unlicense`, README: "Open Public Domain Exercise Dataset") | lista de exercícios, músculos/equipamento/nível e as fotos (`exercises/<id>/0.jpg`, `1.jpg`) |

Textos em português (nome, apelidos, instruções) são nossos, escritos a partir do movimento, não cópia do inglês.
Ressalva: o repositório declara domínio público para dados e imagens, mas não documenta de onde as fotos vieram
(vêm de `wrkout/exercises.json`). Algumas fotos mostram pessoas e, ao fundo, marcas de academia. Se o jurídico
quiser garantia sobre as fotos, o caminho é trocá-las por fotos próprias mantendo os ids; nada no app depende da fonte.

## Migração do seed antigo

`link_seed_exercises_to_catalog()` (rodada no fim do `catalog:import`) preenche `catalog_id` nos `exercises` cujo
nome casa (sem acento) com **um único** item do catálogo (nome ou apelido) e nos `workout_items` ligados a eles.
Não apaga nem altera nome/mídia de ninguém, e pode ser repetida. Os nomes do seed viram apelidos do item que usa a
mesma foto (`EXERCISE_MEDIA`). Fora: "Burpee" (sem foto livre). O botão "Carregar biblioteca" saiu da tela, porque
o catálogo global o substitui; as cópias que já existem continuam em "Meus".

## Limites conhecidos

- Sem vídeo no catálogo: não há pacote licenciado. Vídeo só vem do personal (decisão em aberto 2 da spec).
- Corrigir um item do catálogo não muda fichas já montadas (o item guarda foto do momento).
  Modelos de ficha copiados pelas funções SQL existentes perdem o `catalog_id`, mas mantêm nome e mídia.
- O app não comprime vídeo: recusa o que passar de 3 MB / 10 s e pede um trecho menor.
- Imagens do catálogo ficam em `public/exercises/` (≈ 37 MB no total; 480 px + miniatura de 160 px).
