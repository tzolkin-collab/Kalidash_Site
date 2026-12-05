"use client";

import { useEffect, useRef } from "react";

/* Barra de progresso da leitura. Acompanha a rolagem direto, sem transição (uma transição aqui só atrasa a barra em
 * relação ao dedo) e só com transform: a largura fica fixa e a barra estica por scaleX, sem refazer o layout a cada
 * quadro. O valor vai direto para o elemento, no quadro seguinte, sem passar pelo estado do React. */
export default function ReadingProgressBar() {
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const el = bar.current;
      if (!el) return;
      const total = document.documentElement.scrollHeight - window.innerHeight;
      const progress = total > 0 ? Math.min(1, Math.max(0, window.scrollY / total)) : 0;
      el.style.transform = `scaleX(${progress.toFixed(4)})`;
      el.setAttribute("aria-valuenow", String(Math.round(progress * 100)));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div
      ref={bar}
      role="progressbar"
      aria-valuenow={0}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label="Progresso da leitura"
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        width: "100%",
        height: "3px",
        backgroundColor: "#a88a58" /* dourado da marca */,
        zIndex: 100,
        transform: "scaleX(0)",
        transformOrigin: "left center",
        pointerEvents: "none",
      }}
    />
  );
}
