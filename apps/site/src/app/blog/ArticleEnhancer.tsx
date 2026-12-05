"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import NewsletterSignup from "./NewsletterSignup";
import { MATERIAL_ACCESS_HASH, materialAccessKey, type BannerMaterial } from "@/lib/materials";
import type { NewsletterCta } from "@/lib/newsletterCtas";
import { DEFAULT_BLOG_TEXTS, fillText, type BlogTexts } from "@/lib/blogTexts";
import type { SiteForm } from "@/lib/siteForms";
import styles from "./newsletter.module.css";

/* Os guias longos do blog foram escritos como páginas prontas (HTML com o próprio script). O filtro de HTML tira os scripts
 * e o formulário; aqui o site devolve o que era interativo, sem rodar nada que veio do banco:
 *   - checklist (ul.checklist + p.check-result): conta o que foi marcado;
 *   - calculadora de ROI (section.calc, campos c-a..c-e): recalcula ao digitar;
 *   - exemplos de prompt (.prompt pre): botão Copiar;
 *   - bloco "Material gratuito" (section.gate): o formulário do site entra no lugar do original. Com material
 *     escolhido no admin (Artigo → Banner de material), quem se cadastra recebe o link que abre o material direto;
 *     sem material, o aviso de envio pela equipe. Artigo com material escolhido mas sem o bloco no texto (artigo
 *     novo, ou um guia que perdeu o bloco ao ser editado no editor de blocos): o site monta o bloco antes das
 *     perguntas frequentes, com o título e o resumo do material, e os links "#baixar" do texto levam até ele.
 * Só olha dentro do corpo do artigo ([data-block="article-body"]). */

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const num = (v: number, d = 0) => v.toLocaleString("pt-BR", { maximumFractionDigits: d });

function checklist(body: HTMLElement) {
  const list = body.querySelector<HTMLElement>("ul.checklist");
  const out = body.querySelector<HTMLElement>(".check-result");
  if (!list || !out) return () => {};
  const boxes = [...list.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
  const update = () => {
    const n = boxes.filter((b) => b.checked).length;
    const t = boxes.length;
    out.dataset.state = n === t ? "ok" : n ? "parcial" : "";
    out.textContent =
      n === 0 ? "Marque o que você já tem." : n === t ? `Os ${t} itens de pé: dá para começar pelo primeiro caso de uso.` : `${n} de ${t}. Faltam ${t - n} antes de começar com segurança.`;
  };
  boxes.forEach((b) => b.addEventListener("change", update));
  update();
  return () => boxes.forEach((b) => b.removeEventListener("change", update));
}

function calculadora(body: HTMLElement) {
  const calc = body.querySelector<HTMLElement>("section.calc");
  if (!calc) return () => {};
  const val = (id: string) => Number(calc.querySelector<HTMLInputElement>(`#${id}`)?.value || 0);
  const put = (id: string, text: string) => {
    const el = calc.querySelector<HTMLElement>(`#${id}`);
    if (el) el.textContent = text;
  };
  /* Mesma conta do texto do guia: horas = A × B ÷ 60 × D; economia = horas × C; ROI = (ganho − custo) ÷ custo. */
  const update = () => {
    const horas = ((val("c-a") * val("c-b")) / 60) * (val("c-d") / 100);
    const mes = horas * val("c-c");
    const ano = mes * 12;
    const custo = val("c-e");
    const liquido = ano - custo;
    const payback = mes > 0 ? custo / mes : Infinity;
    put("r-horas", `${num(horas)} h`);
    put("r-ano", brl(ano));
    put("r-liquido", brl(liquido));
    put("r-payback", Number.isFinite(payback) ? `${num(payback, 1)} meses` : "não se paga");
    put("r-roi", custo > 0 ? `${num((liquido / custo) * 100)}%` : "—");
    put(
      "r-verdict",
      !Number.isFinite(payback)
        ? "Com esses números o projeto não se paga. Revise a fração que a IA resolve ou o custo."
        : payback <= 6
          ? "Se paga em até 6 meses: candidato forte para o primeiro caso de uso."
          : payback <= 12
            ? "Se paga dentro do primeiro ano: vale levar para a diretoria."
            : "Passa de um ano para se pagar: procure um processo com mais volume ou menos custo.",
    );
  };
  calc.addEventListener("input", update);
  update();
  return () => calc.removeEventListener("input", update);
}

function copiar(body: HTMLElement) {
  const made: HTMLButtonElement[] = [];
  body.querySelectorAll<HTMLElement>(".prompt").forEach((box) => {
    const pre = box.querySelector("pre");
    if (!pre || box.querySelector("[data-copiar]")) return;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "copy";
    b.dataset.copiar = "";
    b.textContent = "Copiar";
    b.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(pre.textContent ?? "");
        b.textContent = "Copiado";
        b.dataset.done = "";
        setTimeout(() => {
          b.textContent = "Copiar";
          delete b.dataset.done;
        }, 1600);
      } catch {
        b.textContent = "Não deu para copiar";
      }
    });
    box.appendChild(b);
    made.push(b);
  });
  return () => made.forEach((b) => b.remove());
}

/* Tabelas de três colunas ou mais no celular: em vez de rolar de lado com o texto cortado, cada linha vira um bloco
 * (a primeira célula é o título; as outras levam o nome da coluna em cima). Aqui só marcamos a tabela e copiamos o
 * cabeçalho para cada célula; o desenho fica no CSS (article.module.css, table[data-stack]), que só age em tela estreita.
 * Tabela sem linha de cabeçalho fica como está. */
function tabelas(body: HTMLElement) {
  const done: Array<() => void> = [];
  body.querySelectorAll<HTMLTableElement>("table").forEach((table) => {
    const headRow = table.querySelector<HTMLTableRowElement>("thead tr") ?? [...table.rows].find((r) => r.cells.length > 0 && [...r.cells].every((c) => c.tagName === "TH"));
    if (!headRow || headRow.cells.length < 3) return;
    const labels = [...headRow.cells].map((c) => (c.textContent ?? "").trim());
    const cells: HTMLTableCellElement[] = [];
    for (const row of table.rows) {
      if (row === headRow) continue;
      [...row.cells].forEach((cell, i) => {
        if (i === 0 || !labels[i] || cell.colSpan > 1) return;
        cell.dataset.label = labels[i];
        cells.push(cell);
      });
    }
    table.dataset.stack = "";
    headRow.dataset.stackHead = "";
    done.push(() => {
      delete table.dataset.stack;
      delete headRow.dataset.stackHead;
      cells.forEach((c) => delete c.dataset.label);
    });
  });
  return () => done.forEach((f) => f());
}

/* Links internos do texto que não acham o destino. Artigo que passou pelo editor de blocos perde os ids dos títulos,
 * e o sumário escrito no texto ("Neste guia") e os botões "#baixar" ficam apontando para o nada. No clique, o site
 * procura o título com o mesmo texto do link e desce até ele; "#" e "#baixar" descem até o bloco do material, se
 * houver. Sem destino, o clique não faz nada (em vez de jogar a pessoa para o topo da página). */
const plain = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function ancoras(body: HTMLElement) {
  const onClick = (e: MouseEvent) => {
    const a = (e.target as HTMLElement | null)?.closest?.<HTMLAnchorElement>('a[href^="#"]');
    if (!a || !body.contains(a)) return;
    const id = decodeURIComponent((a.getAttribute("href") ?? "").slice(1));
    if (id && document.getElementById(id)) return;
    e.preventDefault();
    const text = plain(a.textContent ?? "");
    const heads = [...body.querySelectorAll<HTMLElement>("h2, h3")];
    let dest: HTMLElement | null =
      id === "" || id === "baixar" ? body.querySelector<HTMLElement>("section.gate") : null;
    if (!dest && text) dest = heads.find((h) => plain(h.textContent ?? "") === text) ?? heads.find((h) => plain(h.textContent ?? "").startsWith(text)) ?? null;
    if (!dest) return;
    dest.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    if (dest.id) history.replaceState(null, "", `#${dest.id}`);
  };
  body.addEventListener("click", onClick);
  return () => body.removeEventListener("click", onClick);
}

/* Bloco "Material gratuito" montado pelo site, para o artigo que tem material escolhido e não traz o bloco no texto.
 * Usa as mesmas classes do bloco dos guias (article.module.css, section.gate). Entra antes das perguntas frequentes
 * ou, sem elas, no fim do texto. */
function buildGate(body: HTMLElement, material: BannerMaterial): { section: HTMLElement; slot: HTMLElement } {
  const el = (tag: string, cls = "", text = "") => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  const section = el("section", "gate");
  section.id = "baixar";
  section.dataset.gateBuilt = "";
  const grid = el("div", "gate-grid");
  const copy = el("div");
  copy.append(el("p", "eyebrow", "Material gratuito"), el("h2", "", material.title));
  if (material.excerpt) copy.append(el("p", "", material.excerpt));
  const slot = el("div");
  slot.dataset.gateForm = "";
  grid.append(copy, slot);
  section.append(grid);
  const faq = [...body.querySelectorAll<HTMLElement>("h2")].find((h) => /perguntas frequentes/i.test(h.textContent ?? ""));
  if (faq && faq.parentElement) faq.parentElement.insertBefore(section, faq);
  else body.appendChild(section);
  return { section, slot };
}

/* Guarda o comprovante do cadastro e devolve o link do material. Sem armazenamento no navegador, o comprovante vai
 * no fragmento do link, que a página do material lê e apaga da barra de endereço. */
function materialLink(material: BannerMaterial, out: Record<string, unknown>): string {
  const href = `/materiais/${encodeURIComponent(material.slug)}`;
  const token = typeof out.access === "string" ? out.access : "";
  if (!token) return href;
  try {
    localStorage.setItem(materialAccessKey(material.slug), token);
    return href;
  } catch {
    return `${href}#${MATERIAL_ACCESS_HASH}=${encodeURIComponent(token)}`;
  }
}

/* Só a parte interativa dos guias (checklist, calculadora, Copiar e links internos), sem o bloco "Material gratuito":
 * é o que a página do material usa, já que ali a pessoa já deu os dados. */
export function GuideInteractions({ watch }: { watch: string }) {
  useEffect(() => {
    const body = document.querySelector<HTMLElement>('[data-block="article-body"]');
    if (!body) return;
    body.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach((a) => a.removeAttribute("target"));
    const undo = [checklist(body), calculadora(body), copiar(body), ancoras(body), tabelas(body)];
    return () => undo.forEach((f) => f());
  }, [watch]);
  return null;
}

type Props = { slug: string; watch: string; material: BannerMaterial | null; cta?: NewsletterCta; texts?: BlogTexts; form?: SiteForm };

/* Bloco "Formulário" do editor (admin > Blog, "/formulario"): o artigo traz só o lugar e os textos
 * (div[data-block="form"] com data-title, data-text, data-button e data-eyebrow); o formulário de verdade é o do site,
 * com as perguntas de admin > Formulários > Inscrição na newsletter. A inscrição entra com a origem
 * "blog-newsletter-artigo-<endereço>-bloco<n>", para dar para ver qual bloco converteu. */
type FormSlot = { el: HTMLElement; cta: NewsletterCta };

function formSlots(body: HTMLElement): FormSlot[] {
  return [...body.querySelectorAll<HTMLElement>('[data-block="form"]')].map((el) => ({
    el,
    cta: {
      enabled: true,
      // vazio = o texto padrão da faixa, o mesmo que o editor mostra em cinza no bloco
      eyebrow: el.dataset.eyebrow?.trim() || "Newsletter",
      title: el.dataset.title?.trim() || "Receba os próximos conteúdos por e-mail.",
      text: el.dataset.text?.trim() || "Um e-mail a cada quinze dias com os novos artigos, cases e materiais sobre IA aplicada à operação.",
      button: el.dataset.button?.trim() || "Quero receber",
      done: el.dataset.done?.trim() || "Inscrição feita. Os próximos conteúdos chegam no seu e-mail.",
    },
  }));
}

export default function ArticleEnhancer({ slug, watch, material, cta, texts = DEFAULT_BLOG_TEXTS, form }: Props) {
  const [gate, setGate] = useState<{ el: HTMLElement; titulo: string } | null>(null);
  const [slots, setSlots] = useState<FormSlot[]>([]);
  const [link, setLink] = useState("");

  useEffect(() => {
    const body = document.querySelector<HTMLElement>('[data-block="article-body"]');
    if (!body) return;
    const undo = [checklist(body), calculadora(body), copiar(body), ancoras(body), tabelas(body)];
    let raf = 0;
    undo.push(() => cancelAnimationFrame(raf));

    /* Blocos de formulário: o texto de reserva sai e o formulário do site entra no lugar (no quadro seguinte, como o
     * do material: o portal precisa do nó já montado). */
    const found = formSlots(body);
    const rafSlots = requestAnimationFrame(() => {
      found.forEach((f) => f.el.replaceChildren());
      setSlots(found);
    });
    undo.push(() => {
      cancelAnimationFrame(rafSlots);
      setSlots([]);
    });

    /* Material gratuito: a 2ª coluna do bloco ficou vazia (o formulário original saiu no filtro); o do site entra nela. */
    let section = body.querySelector<HTMLElement>("section.gate");
    let builtSlot: HTMLElement | null = null;
    if (!section && material) {
      const built = buildGate(body, material);
      section = built.section;
      builtSlot = built.slot;
      const made = built.section;
      undo.push(() => made.remove());
    }
    if (section && !section.id) section.id = "baixar";
    /* Links internos do texto ("#baixar", sumário): o editor de blocos põe target="_blank" em todo link, e o clique
     * abria outra aba em vez de descer até o bloco. */
    body.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach((a) => a.removeAttribute("target"));
    const grid = section?.querySelector<HTMLElement>(".gate-grid") ?? section;
    if (builtSlot) {
      const el = builtSlot;
      raf = requestAnimationFrame(() => setGate({ el, titulo: material?.title ?? "o material" }));
    } else if (grid) {
      let slot = grid.querySelector<HTMLElement>(":scope > [data-gate-form]");
      if (!slot) {
        slot = [...grid.children].find((c) => c.tagName === "DIV" && !c.textContent?.trim()) as HTMLElement | undefined ?? null;
        if (!slot) {
          slot = document.createElement("div");
          grid.appendChild(slot);
        }
        slot.dataset.gateForm = "";
      }
      const titulo = section?.querySelector("h2")?.textContent?.trim() ?? "o material";
      const el = slot;
      /* o portal precisa do nó do HTML do artigo, que só existe depois de montar: entra no quadro seguinte */
      raf = requestAnimationFrame(() => setGate({ el, titulo }));
    }
    return () => undo.forEach((f) => f());
    // material entra pelo slug: o objeto é novo a cada render do servidor
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watch, material?.slug]);

  const blocks = slots.map((sl, i) =>
    createPortal(
      <NewsletterSignup placement="artigo" variant="band" uid={`bloco${i + 1}`} origem={`${slug}-bloco${i + 1}`} cta={sl.cta} form={form} />,
      sl.el,
      `form-${i}`,
    ),
  );
  if (!gate) return <>{blocks}</>;
  const gatePortal = createPortal(
    material ? (
      <NewsletterSignup
        placement="material"
        variant="material"
        origem={material.slug}
        form={form}
        botao={cta?.button ?? "Quero o material"}
        onSent={(out) => setLink(materialLink(material, out))}
        feito={
          <>
            {cta?.done ?? "Pronto. O material já está liberado para você."}{" "}
            <Link className={styles.doneLink} href={link || `/materiais/${encodeURIComponent(material.slug)}`} data-cta={`Abrir material: ${material.title}`.slice(0, 60)}>
              {fillText(texts.materialOpenLabel, { material: material.title })}
            </Link>
          </>
        }
      />
    ) : (
      <NewsletterSignup
        placement="material"
        variant="material"
        origem={slug}
        form={form}
        botao={texts.materialFallbackButton}
        feito={fillText(texts.materialFallbackDone, { titulo: gate.titulo })}
      />
    ),
    gate.el,
  );
  return (
    <>
      {gatePortal}
      {blocks}
    </>
  );
}
