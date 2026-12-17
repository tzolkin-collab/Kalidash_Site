import { API_URL } from "./api";

/* CTAs de inscrição na newsletter (01/12): textos e liga/desliga de cada lugar, editados no admin (Newsletter > CTAs
 * do site) e guardados na API (apps/api/internal/newsletter/ctas.go). Os padrões abaixo são os mesmos de lá: sem a API,
 * o site mostra o texto padrão, e um CTA nunca some por falha de leitura. */

export type NewsletterCtaPlacement = "topo" | "artigo" | "blog" | "material";

export type NewsletterCta = {
  enabled: boolean;
  /** texto pequeno acima do título (só nas faixas: artigo e blog) */
  eyebrow: string;
  title: string;
  text: string;
  button: string;
  /** mensagem depois da inscrição */
  done: string;
};

export type NewsletterCtas = Record<NewsletterCtaPlacement, NewsletterCta>;

const EVERY = "Um e-mail a cada quinze dias";
const DONE = "Inscrição feita. Os próximos conteúdos chegam no seu e-mail.";
const BAND: NewsletterCta = {
  enabled: true,
  eyebrow: "Newsletter",
  title: "Receba os próximos conteúdos por e-mail.",
  text: `${EVERY} com os novos artigos, cases e materiais sobre IA aplicada à operação.`,
  button: "Quero receber",
  done: DONE,
};

export const DEFAULT_NEWSLETTER_CTAS: NewsletterCtas = {
  topo: { enabled: true, eyebrow: "", title: "Receba os próximos artigos no seu e-mail", text: `${EVERY}, sobre IA aplicada à operação.`, button: "Quero receber", done: DONE },
  artigo: BAND,
  blog: BAND,
  material: { enabled: true, eyebrow: "", title: "", text: "", button: "Quero o material", done: "Pronto. O material já está liberado para você." },
};

/** Tag do cache: a API avisa o site por ela quando os CTAs são salvos (route /api/revalidate). */
export const NEWSLETTER_CTAS_TAG = "newsletter-ctas";

/** Lê a configuração (cache de 60 s, como as páginas do blog). Lugar ou campo que faltar fica com o padrão. */
export async function fetchNewsletterCtas(): Promise<NewsletterCtas> {
  try {
    const res = await fetch(`${API_URL}/api/public/newsletter/ctas`, { next: { revalidate: 60, tags: [NEWSLETTER_CTAS_TAG] }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`API respondeu ${res.status}`);
    const data = (await res.json()) as { ctas?: Partial<Record<NewsletterCtaPlacement, Partial<NewsletterCta>>> };
    const out = { ...DEFAULT_NEWSLETTER_CTAS };
    for (const k of Object.keys(out) as NewsletterCtaPlacement[]) {
      const saved = data.ctas?.[k];
      if (!saved) continue;
      const d = out[k];
      const pick = (v: unknown, def: string) => (typeof v === "string" && v.trim() ? v : def);
      out[k] = {
        enabled: k === "material" ? true : saved.enabled !== false,
        eyebrow: pick(saved.eyebrow, d.eyebrow),
        title: pick(saved.title, d.title),
        text: pick(saved.text, d.text),
        button: pick(saved.button, d.button),
        done: pick(saved.done, d.done),
      };
    }
    return out;
  } catch (error) {
    /* Aviso, não erro: a falha já está tratada (ficam os textos padrão). Acontece, por exemplo, com o site apontando
     * para uma API sem esta rota ainda (deploy do site antes do da API): ela responde 401 a rota que não conhece. */
    console.warn("CTAs da newsletter: ficam os textos padrão", error instanceof Error ? error.message : error);
    return DEFAULT_NEWSLETTER_CTAS;
  }
}
