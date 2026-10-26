"use client";

import { useEffect, useState } from "react";

export type Tema = "escuro" | "claro" | "auto";
export type TemaResolvido = "escuro" | "claro";

const KEY = "tema";
const EVENT = "tema-mudou";
const COR_BARRA: Record<TemaResolvido, string> = { escuro: "#0a0b0d", claro: "#ffffff" };

// Roda no <head> antes da primeira pintura, para a página não piscar no tema errado.
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${KEY}");var c=t==="claro"||(t==="auto"&&matchMedia("(prefers-color-scheme: light)").matches)?"claro":"escuro";var e=document.documentElement;e.dataset.tema=c;e.style.colorScheme=c==="claro"?"light":"dark"}catch(_){}})()`;

export function lerTema(): Tema {
  try {
    const t = localStorage.getItem(KEY);
    if (t === "claro" || t === "auto") return t;
  } catch {}
  return "escuro";
}

export function resolverTema(t: Tema): TemaResolvido {
  if (t === "auto") {
    return window.matchMedia("(prefers-color-scheme: light)").matches ? "claro" : "escuro";
  }
  return t;
}

export function aplicarTema(t: Tema) {
  const r = resolverTema(t);
  const el = document.documentElement;
  el.dataset.tema = r;
  el.style.colorScheme = r === "claro" ? "light" : "dark";
  document
    .querySelectorAll('meta[name="theme-color"]')
    .forEach((m) => m.setAttribute("content", COR_BARRA[r]));
}

export function salvarTema(t: Tema) {
  try {
    localStorage.setItem(KEY, t);
  } catch {}
  aplicarTema(t);
  window.dispatchEvent(new Event(EVENT));
}

/** Escolha atual + o tema realmente em uso. Começa em "escuro" até montar (evita divergência de hidratação). */
export function useTema() {
  const [tema, setTema] = useState<Tema>("escuro");
  const [resolvido, setResolvido] = useState<TemaResolvido>("escuro");
  const [pronto, setPronto] = useState(false);

  useEffect(() => {
    const ler = () => {
      const t = lerTema();
      setTema(t);
      setResolvido(resolverTema(t));
      setPronto(true);
    };
    ler();
    window.addEventListener(EVENT, ler);
    window.addEventListener("storage", ler);
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    mq.addEventListener("change", ler);
    return () => {
      window.removeEventListener(EVENT, ler);
      window.removeEventListener("storage", ler);
      mq.removeEventListener("change", ler);
    };
  }, []);

  return { tema, resolvido, pronto };
}
