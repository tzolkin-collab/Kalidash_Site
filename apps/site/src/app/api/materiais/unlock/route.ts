import { NextResponse } from "next/server";
import { API_URL } from "@/lib/api";
import { sanitizeArticleHtml } from "@/lib/sanitizeHtml";

// Proxy server-side para POST /api/public/materials/unlock na API Go: confere o código (ou o comprovante do banner do
// blog, `token`) e devolve o material liberado, com o HTML do corpo já limpo (o navegador só renderiza o que passou
// pelo sanitizador do site).
export async function POST(request: Request) {
  let body: { code?: unknown; slug?: unknown; token?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "corpo inválido" }, { status: 400 });
  }
  const code = typeof body.code === "string" ? body.code.slice(0, 80) : "";
  const slug = typeof body.slug === "string" ? body.slug.slice(0, 255) : "";
  // O comprovante é hexadecimal (48 caracteres); qualquer outra coisa não vai para a API.
  const token = typeof body.token === "string" && /^[a-f0-9]{32,64}$/.test(body.token) ? body.token : "";
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const forwardedFor = request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || "";
  if (forwardedFor) headers["X-Forwarded-For"] = forwardedFor;
  try {
    const upstream = await fetch(`${API_URL.replace(/\/+$/, "")}/api/public/materials/unlock`, {
      method: "POST",
      headers,
      body: JSON.stringify(token ? { token, slug } : { code, slug }),
      cache: "no-store",
    });
    const data = await upstream.json().catch(() => ({}));
    if (upstream.ok && typeof data.body === "string") data.body = sanitizeArticleHtml(data.body);
    return NextResponse.json(data, { status: upstream.status });
  } catch {
    return NextResponse.json({ error: "Não consegui falar com o servidor agora. Tente de novo em instantes." }, { status: 502 });
  }
}
