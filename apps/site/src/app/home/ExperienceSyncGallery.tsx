"use client";

import { useEffect, useRef } from "react";
import styles from "./ExperienceSyncGallery.module.css";

interface PhotoItem {
  src: string;
  alt: string;
  tag?: string;
}

// Fotos e legendas enviadas pela Carol em 20/10/2026 (doc "Copy site - V3 - Imagens").
const ROW_1: PhotoItem[] = [
  { src: "/home/g01-cupula.jpg", alt: "A Cúpula ∙ Governança e segurança de dados", tag: "A Cúpula ∙ Governança e segurança de dados" },
  { src: "/home/g02-zig.jpg", alt: "ZIG ∙ IA para Financeiro e Processos", tag: "ZIG ∙ IA para Financeiro e Processos" },
  { src: "/home/g03-imersao-claude.jpg", alt: "Imersão presencial de Claude", tag: "Imersão presencial de Claude" },
  { src: "/home/g04-quimica.jpg", alt: "Química Anastácio ∙ IA para lideranças", tag: "Química Anastácio ∙ IA para lideranças" },
  { src: "/home/g05-sao-carlos.jpg", alt: "São Carlos Experience", tag: "São Carlos Experience" },
  { src: "/home/g06-saam.jpg", alt: "SAAM Towage ∙ IA para alta liderança", tag: "SAAM Towage ∙ IA para alta liderança" },
  { src: "/home/g07-cooxupe.jpg", alt: "Cooxupé ∙ N8N para T.I", tag: "Cooxupé ∙ N8N para T.I" },
  { src: "/home/g08-clealco.jpg", alt: "Clealco ∙ IA para alta liderança", tag: "Clealco ∙ IA para alta liderança" },
  { src: "/home/g09-nexa.jpg", alt: "Nexa Resources ∙ IA para jurídico", tag: "Nexa Resources ∙ IA para jurídico" },
  // Fotos novas enviadas pela Carol em 21/10/2026 (Drive "fotos dos treinamentos").
  { src: "/home/g17-fdc-tech-week-1.jpg", alt: "Fundação Dom Cabral ∙ Tech Week", tag: "Fundação Dom Cabral ∙ Tech Week" },
  { src: "/home/g19-sifra-1.jpg", alt: "Grupo Sifra ∙ Treinamento de Claude e Lovable", tag: "Grupo Sifra ∙ Treinamento de Claude e Lovable" },
  { src: "/home/g21-cba-premio.jpg", alt: "CBA ∙ Vencedora Prêmio Inovativos 2026", tag: "CBA ∙ Vencedora Prêmio Inovativos 2026" },
  // Fotos novas enviadas pela Carol em 11/12/2026.
  { src: "/home/g22-sonangol-1.jpg", alt: "Sonangol ∙ RH mais estratégico com IA", tag: "Sonangol ∙ RH mais estratégico com IA" },
  // Fotos novas enviadas pela Carol em 10/12/2026 (Drive "Puratos Brazil — Copilot na prática").
  { src: "/home/g24-puratos-1.jpg", alt: "Puratos Brazil ∙ Copilot na prática", tag: "Puratos Brazil ∙ Copilot na prática" },
];

const ROW_2: PhotoItem[] = [
  { src: "/home/g10-agir.jpg", alt: "Agir Saúde ∙ Segurança cibernética para a alta diretoria", tag: "Agir Saúde ∙ Segurança cibernética para a alta diretoria" },
  { src: "/home/g11-conquer.jpg", alt: "Conquer ∙ A era da IA", tag: "Conquer ∙ A era da IA" },
  { src: "/home/g12-totvs.jpg", alt: "Totvs ∙ Liderança & Gestão de projetos", tag: "Totvs ∙ Liderança & Gestão de projetos" },
  { src: "/home/g13-bigdata.jpg", alt: "Big Data Experience", tag: "Big Data Experience" },
  { src: "/home/g14-sicoob.jpg", alt: "Sicoob ∙ IA para alta liderança", tag: "Sicoob ∙ IA para alta liderança" },
  { src: "/home/g15-sky.jpg", alt: "SKY ∙ IA para produtos", tag: "SKY ∙ IA para produtos" },
  { src: "/home/g16-votorantim.jpg", alt: "Votorantim ∙ Análise de Dados suportada por IA", tag: "Votorantim ∙ Análise de Dados suportada por IA" },
  { src: "/home/evento-sala.jpg", alt: "Treinamento Corporativo", tag: "Treinamento Corporativo" },
  { src: "/home/g18-fdc-tech-week-2.jpg", alt: "Fundação Dom Cabral ∙ Tech Week", tag: "Fundação Dom Cabral ∙ Tech Week" },
  { src: "/home/g20-sifra-2.jpg", alt: "Grupo Sifra ∙ Treinamento de Claude e Lovable", tag: "Grupo Sifra ∙ Treinamento de Claude e Lovable" },
  { src: "/home/g23-sonangol-2.jpg", alt: "Sonangol ∙ RH mais estratégico com IA", tag: "Sonangol ∙ RH mais estratégico com IA" },
  { src: "/home/g25-puratos-2.jpg", alt: "Puratos Brazil ∙ Copilot na prática", tag: "Puratos Brazil ∙ Copilot na prática" },
];

// Duplicamos as listas para permitir loop contínuo infinito e sem emendas
const FULL_ROW_1 = [...ROW_1, ...ROW_1];
const FULL_ROW_2 = [...ROW_2, ...ROW_2];

export default function ExperienceSyncGallery() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const row1Ref = useRef<HTMLDivElement>(null);
  const row2Ref = useRef<HTMLDivElement>(null);

  // Ref (sem useState): passar o mouse pausa a deriva sem re-renderizar 52 cards nem resetar o loop/transform.
  const isHoveredRef = useRef(false);
  const isVisibleRef = useRef(false);

  // Posições contínuas (sem wrap) — o wrap é aplicado só ao pintar, eliminando o salto de rebobinamento na emenda.
  const smoothX1 = useRef<number>(-132.815);
  const smoothX2 = useRef<number>(-87.185);
  const ambientOffset = useRef<number>(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const wrapEl = wrapRef.current;
    const row1El = row1Ref.current;
    const row2El = row2Ref.current;
    if (!wrapEl || !row1El || !row2El) return;

    row1El.style.transform = `translate3d(${smoothX1.current.toFixed(2)}px, 0, 0)`;
    row2El.style.transform = `translate3d(${smoothX2.current.toFixed(2)}px, 0, 0)`;

    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) return;

    // Mede a largura real de metade da faixa (1 cópia da fila): funciona igual no desktop (280+10) e no mobile (220+8).
    let setWidth1 = ROW_1.length * 290;
    let setWidth2 = ROW_2.length * 290;
    const measureWidths = () => {
      const w1 = row1El.scrollWidth / 2;
      const w2 = row2El.scrollWidth / 2;
      if (w1 > 0) setWidth1 = w1;
      if (w2 > 0) setWidth2 = w2;
    };
    measureWidths();
    const resizeObserver = new ResizeObserver(measureWidths);
    resizeObserver.observe(row1El);
    resizeObserver.observe(row2El);

    const wrapValue = (val: number, max: number) => {
      const mod = val % max;
      return mod > 0 ? mod - max : mod;
    };

    let animationFrameId = 0;
    let lastTime = 0;

    const tick = (now: number) => {
      if (!isVisibleRef.current) {
        // Pausa o rAF de verdade fora da viewport (zero custo de CPU/GPU no topo/rodapé).
        animationFrameId = 0;
        lastTime = 0;
        return;
      }

      const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 1 / 60;
      lastTime = now;

      const rect = wrapEl.getBoundingClientRect();
      const windowHeight = window.innerHeight;
      const totalTravel = windowHeight + rect.height;
      const currentProgress = Math.max(0, Math.min(1, (windowHeight - rect.top) / totalTravel));

      // Deriva normalizada por tempo (~21 px/s): mesma velocidade em 60Hz, 120Hz e 144Hz.
      if (!isHoveredRef.current) {
        ambientOffset.current += 21 * dt;
      }

      const target1 = -132.815 - currentProgress * 420 - ambientOffset.current;
      const target2 = -87.185 + currentProgress * 360 + ambientOffset.current * 0.8;

      // Interpolação independente de frame rate sobre o valor contínuo (nunca rebobina na emenda).
      const factor = 1 - Math.pow(1 - 0.09, dt * 60);
      smoothX1.current += (target1 - smoothX1.current) * factor;
      smoothX2.current += (target2 - smoothX2.current) * factor;

      const draw1 = wrapValue(smoothX1.current, setWidth1);
      const draw2 = wrapValue(smoothX2.current, setWidth2);

      row1El.style.transform = `translate3d(${draw1.toFixed(2)}px, 0, 0)`;
      row2El.style.transform = `translate3d(${draw2.toFixed(2)}px, 0, 0)`;

      animationFrameId = requestAnimationFrame(tick);
    };

    const start = () => {
      if (!animationFrameId) {
        lastTime = 0;
        animationFrameId = requestAnimationFrame(tick);
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = Boolean(entries[0]?.isIntersecting);
        isVisibleRef.current = visible;
        if (visible) {
          start();
        } else if (animationFrameId) {
          cancelAnimationFrame(animationFrameId);
          animationFrameId = 0;
          lastTime = 0;
        }
      },
      { rootMargin: "250px 0px" }
    );
    observer.observe(wrapEl);

    return () => {
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
      observer.disconnect();
      resizeObserver.disconnect();
    };
  }, []);

  return (
    <div
      ref={wrapRef}
      className={`${styles.syncScrollWrap} sync-scroll-wrap`}
      onMouseEnter={() => { isHoveredRef.current = true; }}
      onMouseLeave={() => { isHoveredRef.current = false; }}
      aria-label="Galeria de registros de campo, imersões e workshops da Kalidash"
    >
      {/* Linha 1 */}
      <div
        id="sync-row1"
        ref={row1Ref}
        className={styles.syncRow}
      >
        {FULL_ROW_1.map((item, idx) => (
          <div key={`row1-${idx}`} className={styles.syncCard}>
            <img
              src={item.src}
              alt={item.alt}
              width={280}
              height={184}
              loading="lazy"
              decoding="async"
              className={styles.syncImg}
            />
            <div className={styles.syncVignette} aria-hidden="true" />
            {item.tag && <span className={styles.syncBadge}>{item.tag}</span>}
          </div>
        ))}
      </div>

      {/* Linha 2 */}
      <div
        id="sync-row2"
        ref={row2Ref}
        className={styles.syncRow}
      >
        {FULL_ROW_2.map((item, idx) => (
          <div key={`row2-${idx}`} className={styles.syncCard}>
            <img
              src={item.src}
              alt={item.alt}
              width={280}
              height={184}
              loading="lazy"
              decoding="async"
              className={styles.syncImg}
            />
            <div className={styles.syncVignette} aria-hidden="true" />
            {item.tag && <span className={styles.syncBadge}>{item.tag}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
