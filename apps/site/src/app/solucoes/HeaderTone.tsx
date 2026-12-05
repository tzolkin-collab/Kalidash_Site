"use client";

import { useEffect } from "react";

/* Diz ao CSS se o que está sob o cabeçalho é claro ou escuro (html[data-header-tone]), para a logo do cabeçalho trocar de cor
 * (branca sobre Imperial, Imperial sobre claro) sem mexer em nada do comportamento dele (some ao rolar, volta ao subir, logo que
 * recolhe). Não renderiza nada e não mexe no layout; sem JS a logo fica na cor padrão.
 * Global: está no HomeHeader, então vale em todas as páginas. Duas fontes, nesta ordem:
 *  1. seções marcadas com data-tone ("dark" ou outra coisa = claro), como nas páginas de capítulos;
 *  2. sem marcação, mede a cor de fundo do que está sob o topo da tela (sobe pelos ancestrais até achar um fundo opaco). */
const luminance = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

type Under = { tone: "dark" | "light"; color: string };

/* O fundo opaco que está sob o cabeçalho: o tom (para a logo) e a cor exata (para a barra do celular, que precisa ser da
 * cor da seção; branca fixa, ela destoava sobre as seções Limestone). */
function underHeader(): Under {
  const stack = document.elementsFromPoint(Math.round(window.innerWidth / 2), 44);
  for (const el of stack) {
    if (el.closest('header[data-block="home-header"]')) continue;
    /* Camadas da transição de página (celular): não são a página; a página nova monta coberta por elas. */
    if (el.closest("[data-route-transition]")) continue;
    if (getComputedStyle(el).position === "fixed") continue;
    for (let n: Element | null = el; n; n = n.parentElement) {
      const m = getComputedStyle(n).backgroundColor.match(/rgba?\(([^)]+)\)/);
      if (!m) continue;
      const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map((v) => parseFloat(v));
      if (a > 0.6) return { tone: luminance(r, g, b) < 0.4 ? "dark" : "light", color: `rgb(${r}, ${g}, ${b})` };
    }
  }
  return { tone: "light", color: "#fff" };
}

export default function HeaderTone() {
  useEffect(() => {
    const root = document.documentElement;
    /* --header-under: cor da barra do cabeçalho no celular (home.module.css). Só vale quando a medição concorda com o tom
     * em uso; se a seção marcada diz outro tom (fundo com imagem, por exemplo), a barra fica com a cor padrão do tom. */
    const paint = (under: Under, tone: string) => {
      if (under.tone === tone && tone === "light") root.style.setProperty("--header-under", under.color);
      else root.style.removeProperty("--header-under");
    };
    /* Só blocos de página contam como fundo. A logo (BrandLogo, inclusive a do rodapé) e etiquetas pequenas também usam
     * data-tone para outra coisa; se entrassem aqui, uma página sem capítulos ficaria presa ao modo "marcado" com só a logo
     * do rodapé e a logo do cabeçalho nunca clarearia sobre as faixas Imperial. */
    const marked = [...document.querySelectorAll<HTMLElement>("[data-tone]")].filter(
      (el) =>
        (el.dataset.tone === "dark" || el.dataset.tone === "soft" || el.dataset.tone === "paper") &&
        !el.closest('header[data-block="home-header"]') &&
        !(el instanceof SVGElement) &&
        el.tagName !== "SPAN",
    );
    let io: IntersectionObserver | undefined;
    let frame = 0;
    const cleanup: Array<() => void> = [];

    if (marked.length) {
      const seen = new Map<Element, boolean>();
      const apply = () => {
        /* O último elemento visível na faixa do topo (ordem do documento) é o que está sob o cabeçalho. */
        let tone = "";
        for (const el of marked) if (seen.get(el)) tone = el.dataset.tone === "dark" ? "dark" : "light";
        /* Nenhum bloco marcado sob o cabeçalho (ex.: páginas que só marcam a abertura, depois que ela sai): mede o fundo real. */
        const under = underHeader();
        root.dataset.headerTone = tone || under.tone;
        paint(under, tone || under.tone);
      };
      io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) seen.set(e.target, e.isIntersecting);
          apply();
        },
        { rootMargin: "0px 0px -92% 0px", threshold: 0 },
      );
      marked.forEach((el) => io!.observe(el));
      /* Fora dos blocos marcados a medição precisa acompanhar a rolagem (o observador só avisa ao entrar/sair deles). */
      const onScroll = () => {
        if (!frame)
          frame = requestAnimationFrame(() => {
            frame = 0;
            if (![...seen.values()].some(Boolean)) apply();
          });
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      cleanup.push(() => {
        window.removeEventListener("scroll", onScroll);
        if (frame) cancelAnimationFrame(frame);
      });
    } else {
      const update = () => {
        frame = 0;
        const under = underHeader();
        root.dataset.headerTone = under.tone;
        paint(under, under.tone);
      };
      const onScroll = () => {
        if (!frame) frame = requestAnimationFrame(update);
      };
      update();
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("resize", onScroll);
      cleanup.push(() => {
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("resize", onScroll);
        if (frame) cancelAnimationFrame(frame);
      });
    }
    /* A página nova monta coberta pela transição (celular) ou pela abertura da Home: quando elas saem, um evento de rolagem
     * sintético faz a medição rodar de novo (sem ele, a cor errada ficava até o usuário rolar). */
    const mo = new MutationObserver(() => {
      if (root.hasAttribute("data-route-cover")) return;
      window.requestAnimationFrame(() => window.dispatchEvent(new Event("scroll")));
    });
    mo.observe(root, { attributes: true, attributeFilter: ["data-route-cover", "data-intro"] });
    cleanup.push(() => mo.disconnect());
    return () => {
      io?.disconnect();
      cleanup.forEach((fn) => fn());
      delete root.dataset.headerTone;
      root.style.removeProperty("--header-under");
    };
  }, []);
  return null;
}
