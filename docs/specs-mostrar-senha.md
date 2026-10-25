# Especificação: mostrar a senha enquanto digita

**Objetivo:** permitir que a pessoa veja o que digitou no campo de senha, para evitar erro de
digitação no celular (principal motivo de "senha incorreta" e de pedidos de recuperação).

## Onde
O botão aparece em **todos** os campos de senha do app, não só no login, para o comportamento ser
igual em toda parte:

| Tela | Arquivo | Campos |
|---|---|---|
| Entrar | `app/login/page.tsx` | Senha |
| Criar conta | `app/cadastro/page.tsx` | Senha |
| Redefinir senha (link do e-mail) | `components/PasswordFields.tsx` | Nova senha, Confirmar nova senha |
| Configurações → Alterar senha | `components/ChangePassword.tsx` + `PasswordFields` | Senha atual, Nova senha, Confirmar |

## Comportamento
- **Botão com ícone de olho** dentro do campo, à direita.
  - Senha oculta: ícone de olho, rótulo acessível "Mostrar senha".
  - Senha visível: ícone de olho cortado, rótulo "Ocultar senha".
- **Começa sempre oculta.** Tocar alterna entre `type="password"` e `type="text"`.
- **Cada campo tem o seu botão.** Mostrar "Nova senha" não mostra "Confirmar".
- **Não atrapalha a digitação:** ao tocar no botão, o foco e a posição do cursor continuam no campo
  (no celular o teclado não fecha). O botão não envia o formulário (`type="button"`).
- **Volta a ocultar** ao enviar o formulário (com sucesso ou erro) e ao sair da tela.
- **Gerenciadores de senha** (iCloud Keychain, Google, 1Password) continuam funcionando: o campo
  nasce como `password` e mantém o `autoComplete` atual (`current-password` / `new-password`).

## Visual
- Ícone de 18 px, cor `text-zinc-400`, `hover:text-zinc-200`; área de toque de **44 × 44 px**.
- O campo ganha espaço à direita (`pr-12`) para o texto não passar por baixo do ícone.
- Sem mudança de altura nem de layout ao alternar.

## Acessibilidade
- `<button type="button" aria-label="Mostrar senha" aria-pressed={visível} aria-controls={id do campo}>`.
- Alcançável pelo teclado (Tab), ativa com Enter/Espaço.
- O rótulo muda junto com o estado ("Mostrar senha" ↔ "Ocultar senha").

## Implementação
- Novo componente `components/PasswordInput.tsx`, com as mesmas props de um `<input>` (`id`,
  `value`, `onChange`, `autoComplete`, `required`, `minLength`, `className`), que renderiza o campo e
  o botão. Estado local `visible`.
- Para preservar foco e cursor: `onMouseDown={(e) => e.preventDefault()}` no botão (impede que ele
  roube o foco); ao alternar, devolve o foco ao campo e restaura `selectionStart/selectionEnd`.
- Volta a ocultar: o formulário chama um `reset` (ou o componente oculta no `submit` do `form` pai
  via `onSubmit` capturado com `form.addEventListener("submit", ...)`).
- Ícones `Eye` e `EyeOff` em `components/Icons.tsx`, no mesmo estilo (traço) dos ícones atuais.
- Trocar os 4 lugares acima para usar `PasswordInput`.

## Fora do escopo
- Aviso de Caps Lock ligado.
- Medidor de força da senha (as regras atuais — 8 caracteres, letras e números — continuam).

## Critérios de aceite
- Em cada tela da tabela, o campo começa oculto; tocar no olho mostra o texto e muda o ícone e o
  rótulo; tocar de novo oculta.
- No celular, tocar no olho no meio da digitação não fecha o teclado e o cursor continua no mesmo
  lugar.
- Enviar o formulário com a senha visível deixa o campo oculto de novo.
- Salvar/preencher senha pelo gerenciador do navegador continua funcionando na tela de login.
- Navegável só pelo teclado, com leitor de tela anunciando "Mostrar senha" / "Ocultar senha".
