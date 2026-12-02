import { timingSafeEqual } from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { NEWSLETTER_CTAS_TAG } from "@/lib/newsletterCtas";
import { BLOG_TEXTS_TAG } from "@/lib/blogTexts";
import { SITE_FORMS_TAG } from "@/lib/siteForms";

// Chamado pela API em Go quando um artigo é criado/editado/excluído, pra /blog e /blog/[slug]
// regenerarem na hora (em vez de esperar o revalidate de 60s). Protegido por REVALIDATE_SECRET
// (o mesmo valor está no .env da API); sem o segredo configurado, o endpoint fica desligado.
export const dynamic = "force-dynamic";

// /materiais e /materiais/<slug>: a API avisa ao salvar um material (internal/materials); antes o aviso era descartado
// aqui e a página esperava o revalidate de 60 s.
const ALLOWED = /^(\/blog(\/categoria\/[a-z0-9-]+|\/[a-z0-9-]+)?|\/materiais(\/[a-z0-9-]+)?|\/sitemap\.xml)$/;
// Tags de dados que várias páginas usam (fetch com next.tags): os CTAs da newsletter (lib/newsletterCtas.ts), os textos
// do blog (lib/blogTexts.ts) e os formulários do site (lib/siteForms.ts).
const ALLOWED_TAGS = new Set([NEWSLETTER_CTAS_TAG, BLOG_TEXTS_TAG, SITE_FORMS_TAG]);

function sameSecret(received: string | null, expected: string): boolean {
  if (!received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret) return Response.json({ ok: false, error: "desativado" }, { status: 503 });
  if (!sameSecret(request.headers.get("x-revalidate-secret"), secret)) {
    return Response.json({ ok: false }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as { paths?: unknown; tags?: unknown } | null;
  const paths = Array.isArray(body?.paths)
    ? (body.paths as unknown[]).filter((p): p is string => typeof p === "string" && ALLOWED.test(p))
    : [];
  const tags = Array.isArray(body?.tags)
    ? (body.tags as unknown[]).filter((t): t is string => typeof t === "string" && ALLOWED_TAGS.has(t))
    : [];
  for (const path of paths) revalidatePath(path);
  // expire 0: a próxima visita já busca o dado novo (mudança feita no admin, rara; vale esperar a busca)
  for (const tag of tags) revalidateTag(tag, { expire: 0 });
  return Response.json({ ok: true, revalidated: paths, tags });
}
