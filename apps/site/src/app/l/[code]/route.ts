import { API_URL } from "@/lib/api";

/* Link curto de divulgação: kalidash.com.br/l/<código> (gerado no admin, página Links; API em
 * apps/api/campaign_links.go). Pergunta à API o destino e as UTMs do código e redireciona (302) para a página com as
 * UTMs na URL; lá o tracking do site (lib/tracking.ts) guarda a atribuição como em qualquer link de campanha.
 * O referrer original (ex.: Instagram) e os ids de clique que a rede acrescenta (fbclid…) seguem no
 * redirecionamento. Código desconhecido ou arquivado leva para a
 * home, sem UTMs: um link antigo num post nunca dá erro. O destino pode ser também o endereço completo de um projeto
 * conectado (LP de evento com o connect.js): a API só grava esse endereço se o domínio for de um projeto conectado. */

const CODE = /^[a-z0-9]{4,16}$/i;

type Resolved = { destination: string; utm: Record<string, string> };

async function resolve(code: string, userAgent: string, clientIp: string): Promise<Resolved | null> {
  try {
    const proxySecret = (process.env.REVALIDATE_SECRET ?? "").trim();
    const res = await fetch(`${API_URL.replace(/\/+$/, "")}/api/public/links/${encodeURIComponent(code.toLowerCase())}`, {
      cache: "no-store",
      // Navegador de quem clicou: a API não conta clique de robô de prévia (WhatsApp, LinkedIn...).
      // IP de quem clicou: a API só aceita X-Client-IP quando o segredo compartilhado do proxy bate.
      headers: {
        "X-Client-User-Agent": userAgent.slice(0, 400),
        ...(clientIp ? { "X-Client-IP": clientIp } : {}),
        ...(proxySecret ? { "X-Internal-Proxy-Secret": proxySecret } : {}),
      },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Resolved;
    // A API só grava caminhos do site ou endereços de projeto conectado; conferir a forma de novo impede que um
    // destino adulterado vire redirecionamento para javascript:, outro esquema ou "//host".
    if (!validDestination(data.destination)) return null;
    return data;
  } catch {
    return null;
  }
}

function validDestination(d: unknown): d is string {
  if (typeof d !== "string") return false;
  if (d.startsWith("/")) return !d.startsWith("//") && !d.includes("\\");
  try {
    const u = new URL(d);
    return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password;
  } catch {
    return false;
  }
}

function redirect(to: URL): Response {
  return new Response(null, {
    status: 302,
    headers: { Location: to.toString(), "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" },
  });
}

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const here = new URL(request.url);
  const clientIp = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim().slice(0, 64);
  const found = CODE.test(code) ? await resolve(code, request.headers.get("user-agent") ?? "", clientIp) : null;
  if (!found) return redirect(new URL("/", here));

  const to = new URL(found.destination, here);
  // O que a rede acrescentou ao link curto (fbclid do Instagram/Facebook, gclid…) segue para a página: o tracking do
  // site guarda o id do clique e monta o _fbc da Meta. UTMs vindas na URL não valem: as do link mandam.
  for (const [k, v] of here.searchParams) {
    if (!k.toLowerCase().startsWith("utm_") && v) to.searchParams.set(k, v.slice(0, 500));
  }
  for (const [k, v] of Object.entries(found.utm ?? {})) {
    if (k.startsWith("utm_") && v) to.searchParams.set(k, v);
  }
  return redirect(to);
}
