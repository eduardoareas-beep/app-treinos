# Especificação: tema claro e escuro (fundo preto ou branco)

**Objetivo:** deixar a pessoa escolher entre fundo **escuro** (o visual atual) e fundo **claro**
(branco), ou seguir o que o celular/computador já usa. Ajuda a ler no sol, na academia clara, e a
quem se incomoda com tela escura.

## Situação atual
- O app só tem o tema escuro. As cores vêm de `tailwind.config.ts` (`ink-*`, `brand-*`) e do Tailwind
  padrão (`zinc-*`, `red/amber/emerald…`), fixas.
- Uso no código (contagem de classes): `text-zinc-*` 332, `bg-ink-*` 84, `border-ink-*` 59,
  `text-brand-*` 55, `bg-brand-*` 46, `text-ink-*` 27 (quase todos `text-ink-950` sobre botão
  verde), cores de status (`text-red/amber/emerald…`) 57, `bg-<status>` 20.
- Cores fixas em hexadecimal: gráficos (`LineChart.tsx`, `charts/WeeklyAdherenceChart.tsx`, cores de
  série em `lib/assessment.ts`), `NotificationSettings.tsx` (`accent-[#c3f53c]`), `app/layout.tsx`
  (`themeColor`) e `app/manifest.ts`.
- A ficha impressa/PDF já é branca (`@media print` e `FichaPrint.tsx`). Não muda.

## Escolha da pessoa
Três opções, em **Configurações → Aparência**, nas duas áreas (personal: `/painel/configuracoes`;
aluno: `/treino/configuracoes`):

| Opção | Efeito |
|---|---|
| **Escuro** | Visual atual (fundo preto). |
| **Claro** | Fundo branco. |
| **Automático** | Segue o sistema (`prefers-color-scheme`) e muda sozinho. |

- **Padrão: Escuro** (ninguém vê o app mudar de repente). Quem escolher "Automático" passa a seguir
  o sistema.
- Atalho rápido: botão de sol/lua no cabeçalho do celular e na barra lateral do desktop, que alterna
  Escuro ↔ Claro (fora do "Automático"; tocar nele passa a fixar a escolha).
- A escolha vale **neste aparelho** (guardada no navegador, `localStorage["tema"]`), igual para
  personal e aluno. Não vai para o banco (ver "Decisões em aberto").

## Como funciona (técnica)
Trocar as cores por **variáveis CSS**, em vez de mexer nas ~600 classes espalhadas.

1. `app/globals.css`: define as variáveis por tema, em canais RGB para o Tailwind aceitar opacidade
   (`bg-ink-950/95`, `border-brand-400/40`):
   - `:root, [data-tema="escuro"]` → valores de hoje.
   - `[data-tema="claro"]` → valores claros.
2. `tailwind.config.ts`: `ink`, `zinc` e as cores de status passam a apontar para as variáveis
   (`rgb(var(--ink-900) / <alpha-value>)`). Os nomes das classes **não mudam**, então
   `bg-ink-900`, `text-zinc-100` etc. trocam sozinhos.
3. A escala é **invertida** no claro: `ink-950` (fundo) vira quase branco, `ink-900/850/800` viram
   cinzas muito claros, `ink-700` (bordas) vira cinza médio; `zinc-100` (texto principal) vira quase
   preto, `zinc-400/500` (texto secundário) escurecem para manter contraste.
4. Sem piscar: um `<script>` curto no `<head>` de `app/layout.tsx` lê `localStorage` e coloca
   `data-tema` em `<html>` **antes** da primeira pintura. "Automático" resolve pelo
   `matchMedia`. `<html>` recebe `suppressHydrationWarning`.
5. Novo `components/ThemeToggle.tsx` (botão rápido) e `components/ThemeSettings.tsx` (3 opções em
   Configurações). Um pequeno hook `lib/theme.ts` lê/grava a escolha, aplica `data-tema` e escuta a
   mudança do sistema quando está em "Automático".
6. `color-scheme: dark|light` no `<html>` para barras de rolagem, campos de data e `accent-color`
   nativos acompanharem.

## Pontos que não viram sozinhos (ajuste manual)
- **Botão verde com texto escuro** (`bg-brand-300 text-ink-950`, 27 usos): como `ink-950` fica
  branco no claro, o texto sumiria. Criar o token `on-brand` (sempre escuro) e trocar esses
  `text-ink-950` por `text-on-brand`.
- **Verde-limão como texto** (`text-brand-300/400`, 55 usos): `#c3f53c` sobre branco fica ilegível
  (contraste ~1,2:1). No claro, `brand-300/400` usados como texto mapeiam para o tom escuro
  (`brand-700`, `#4d7c0f`, contraste ~5:1). Fundos/botões verdes continuam limão.
- **Cores de status** (`text-red-300`, `text-amber-300`, `text-emerald-300`… e fundos
  `bg-red-500/10`): no claro usar tons 600/700 para texto e tons 50/100 para fundo. Mapeadas nas
  variáveis, igual ao item anterior.
- **Gráficos** (SVG com hex fixo): trocar por `currentColor`/variáveis (`--grafico-grade`,
  `--grafico-eixo`, `--grafico-linha`). Cores das séries (`lib/assessment.ts`) recebem variante
  clara com contraste suficiente sobre branco.
- **Sombras e bordas**: no claro, `.card` ganha borda cinza-clara e sombra leve, porque o branco
  sobre branco não separa como o preto sobre preto.
- **Imagens de exercício** (miniaturas/GIF): têm fundo próprio; conferir se não ficam "caixas
  brancas" no escuro nem escuras demais no claro.
- **`themeColor` e `manifest`**: `viewport.themeColor` com duas entradas por `media`
  (`#0a0b0d` escuro / `#ffffff` claro) e, ao escolher manualmente, o script atualiza a
  `<meta name="theme-color">`. `manifest.ts` fica escuro (limitação: o manifest é único, a barra de
  status do app instalado usa o valor dele).
- **iOS (Capacitor)** `ios/`, `android/`: `statusBarStyle: "black-translucent"` hoje; verificar que
  o texto da barra de status continua legível no claro. Se não, ajustar com `StatusBar.setStyle`.

## Acessibilidade
- Contraste mínimo **4,5:1** para texto normal e **3:1** para texto grande/ícones, nos dois temas
  (o escuro atual já passa na maior parte; o claro será conferido par a par).
- Foco visível (`focus:ring-brand-*`) legível nos dois: no claro o anel usa o tom escuro.
- Botões do seletor com `aria-pressed`/`role="radiogroup"` e rótulos em português:
  "Escuro", "Claro", "Automático".
- Respeitar `prefers-reduced-motion`: sem transição de cor ao trocar (troca instantânea).

## Critérios de aceite
1. Em Configurações → Aparência, escolher Claro muda **todas** as telas (personal e aluno) sem
   recarregar; Escuro volta ao visual atual; Automático segue o sistema e reage quando o sistema
   muda.
2. A escolha permanece após fechar e reabrir o app, e **não pisca** o tema errado ao carregar.
3. Nenhum texto fica ilegível ou "some" (varredura em: login, cadastro, painel, aluno, ficha,
   execução do treino, progresso/gráficos, avaliações, mensagens, financeiro, agenda, diálogos,
   notificações).
4. Contraste dos pares principais (texto/fundo, texto secundário/fundo, botão verde, links, status)
   ≥ 4,5:1 no claro.
5. PDF e impressão da ficha continuam idênticos (brancos).
6. `npx tsc --noEmit`, testes (`npm test`) e `npm run build` passam; verificado no navegador em
   largura de celular e de desktop, nos dois temas.

## Passos de implementação
1. Variáveis CSS + `tailwind.config.ts` + script anti-piscada + `lib/theme.ts`.
2. `ThemeSettings` (Configurações, personal e aluno) e `ThemeToggle` (cabeçalho/sidebar do painel e
   da área do aluno).
3. Token `on-brand` e troca dos `text-ink-950` sobre verde.
4. Mapear `brand` como texto e cores de status nas variáveis.
5. Gráficos e `NotificationSettings` (hex fixo → variáveis).
6. `themeColor`/`color-scheme` e `.card` com sombra no claro.
7. Varredura visual das telas nos dois temas, ajuste de contraste, testes.

## Fora do escopo
- Outras cores de destaque/personalização de marca.
- Tema por aluno definido pelo personal.
- Sincronizar a escolha entre aparelhos (ver abaixo).
- Redesenhar telas: só cores mudam, não layout.

## Decisões em aberto
1. **Padrão:** Escuro (proposto) ou Automático?
2. **Onde guardar a escolha:** só no aparelho (proposto, simples, sem migração) ou na conta
   (`profiles.tema`, vale em todo aparelho; exige coluna nova no Supabase e uma chamada a mais ao
   carregar)?
3. **Atalho no cabeçalho:** quer o botão sol/lua sempre visível (proposto) ou só dentro de
   Configurações?
