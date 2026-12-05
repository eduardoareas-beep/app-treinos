// Partes do tema que o servidor também lê (layout, manifest, tailwind.config):
// por isso fora de lib/theme.ts, que é "use client".

// Fundo do app nos dois temas (os mesmos de --ink-950 em globals.css): barra do
// navegador, tela de abertura do app instalado e texto sobre cor viva.
export const THEME_DARK = "#0a0b0d";
export const THEME_LIGHT = "#ffffff";

export const THEME_KEY = "tema";

// Roda no <head> antes da primeira pintura, para a página não piscar no tema errado.
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");var c=t==="claro"||(t==="auto"&&matchMedia("(prefers-color-scheme: light)").matches)?"claro":"escuro";var e=document.documentElement;e.dataset.tema=c;e.style.colorScheme=c==="claro"?"light":"dark"}catch(_){}})()`;
