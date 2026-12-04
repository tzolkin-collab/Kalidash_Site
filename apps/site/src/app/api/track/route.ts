import { API_URL } from "@/lib/api";

/* Sessões do site (lib/sessionTracker.ts → aqui → POST /api/public/track na API Go, apps/api/site_sessions.go).
 * Mesmo desenho do proxy de leads (app/api/leads): a chamada sai do servidor, sem CORS, com o IP (só para o limite por
 * IP da API, que não grava IP) e o user-agent do navegador (celular ou computador, navegador, robôs fora). Responde
 * 204 sempre que a API aceita ou descarta; o navegador nunca espera por isto. */

const MAX_BODY_BYTES = 16 * 1024; // mesmo teto da API (trackBodyLimit)

export async function POST(request: Request) {
  // SITE_TRACK_OFF=1: site local lendo a API de produção (launch "kalidash-site-api-prod") não grava sessões lá.
  if (process.env.SITE_TRACK_OFF === "1") return new Response(null, { status: 204 });
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!rawBody || Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
    return new Response(null, { status: 400 });
  }

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const forwardedFor = request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || "";
  if (forwardedFor) headers["X-Forwarded-For"] = forwardedFor;
  const userAgent = request.headers.get("user-agent") || "";
  if (userAgent) headers["X-Client-User-Agent"] = userAgent.slice(0, 400);

  try {
    const upstream = await fetch(`${API_URL.replace(/\/+$/, "")}/api/public/track`, {
      method: "POST",
      headers,
      body: rawBody,
      cache: "no-store",
    });
    return new Response(null, { status: upstream.ok ? 204 : upstream.status });
  } catch {
    return new Response(null, { status: 502 });
  }
}
