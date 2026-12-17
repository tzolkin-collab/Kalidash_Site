"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MaterialContent, MaterialHead } from "./MaterialView";
import { MATERIAL_ACCESS_HASH, materialAccessKey, materialGateTexts, materialLeadSource, type PublicMaterial } from "@/lib/materials";
import { DEFAULT_FORMS, answersList, answersMessage, fieldError, type Answers, type FormField, type SiteForm } from "@/lib/siteForms";
import { getVisitorPass, saveVisitorPass } from "@/lib/visitor";
import { getAttribution, newEventId, trackSignup } from "@/lib/tracking";
import { trackFormError, trackFormSubmit, trackSessionEvent } from "@/lib/sessionTracker";
import styles from "./materiais.module.css";

// Código do link (?codigo=agente7). Desde 04/12/2026 ninguém digita código: ele vai no link que a automação manda
// e só diz à equipe por qual vídeo ou post a pessoa veio (fica no lead como "Código agente7"). Fica salvo no
// navegador, por material, para o lead não perder a origem se a pessoa voltar sem ele.
export const codeKey = (slug: string) => `kalidash-material:${slug}`;
export const CODE_PARAM = "codigo";
function linkCode(slug: string): string {
  const fromUrl = (new URLSearchParams(window.location.search).get(CODE_PARAM) || "").trim().slice(0, 60);
  try {
    if (fromUrl) localStorage.setItem(codeKey(slug), fromUrl);
    return fromUrl || localStorage.getItem(codeKey(slug)) || "";
  } catch {
    return fromUrl;
  }
}

// Libera pelo código ou pelo comprovante (token) do formulário do material ou do banner do blog: os dados já vieram.
export async function unlockMaterial(by: { code?: string; token?: string; slug?: string }): Promise<PublicMaterial> {
  const res = await fetch("/api/materiais/unlock", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(by),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Não consegui liberar agora. Tente de novo.");
  return data as PublicMaterial;
}

// Comprovante (formulário do material ou banner do blog): o salvo no navegador ou o do fragmento do link
// (#acesso=...), que sai da barra de endereço assim que é lido.
function accessToken(slug: string): string {
  const hash = new URLSearchParams(window.location.hash.slice(1)).get(MATERIAL_ACCESS_HASH) || "";
  if (hash) {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    return hash;
  }
  try { return localStorage.getItem(materialAccessKey(slug)) || ""; } catch { return ""; }
}

/* Regra "quem já deixou os dados não preenche de novo" (admin > Formulários): envia o pedido do material só com o passe
 * do visitante; a API completa com os dados que já tem e o pedido aparece no CRM como os outros. Devolve null quando a
 * pessoa precisa preencher (sem passe, regra desligada, falta o WhatsApp). Uma tentativa por material e por página. */
const passAttempts = new Map<string, Promise<PublicMaterial | null>>();
function openWithPass(slug: string, code: string): Promise<PublicMaterial | null> {
  const visitor = getVisitorPass();
  if (!visitor) return Promise.resolve(null);
  const key = `${slug}:${code}`;
  let attempt = passAttempts.get(key);
  if (!attempt) {
    attempt = (async () => {
      try {
        const res = await fetch("/api/leads", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ visitor, source: materialLeadSource(slug), event_id: newEventId(), materialCode: code || undefined, attribution: getAttribution() }),
        });
        const out = await res.json().catch(() => ({}));
        const token = res.ok && typeof out.access === "string" ? out.access : "";
        if (!token) return null;
        try { localStorage.setItem(materialAccessKey(slug), token); } catch {}
        saveVisitorPass(out);
        // O pedido virou lead no CRM: a visita fica como convertida (inscrição de material) e liga à ficha (event_id), como no
        // formulário. Antes ia um cta_click inventado, que contava clique em CTA e não marcava a conversão. Sem
        // Pixel nem GA4: a API não manda conversão para o passe (reused), a pessoa já converteu antes.
        if (typeof out.eventId === "string") trackSessionEvent("signup", { form: materialLeadSource(slug), event_id: out.eventId }, true);
        return await unlockMaterial({ token, slug });
      } catch {
        return null;
      }
    })();
    passAttempts.set(key, attempt);
  }
  return attempt;
}

class UnlockError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

// Página de um material que ainda não abriu: pede os dados antes (formulário "Material").
//   1. Com comprovante (do formulário desta página ou do banner do blog, salvo no navegador ou no #acesso=): abre.
//   2. Sem ele: mostra o formulário direto. O código do link (?codigo=) vai junto no envio, só para rastrear.
//   3. O envio vira lead e devolve o comprovante, que abre o material na hora.
export function GatedMaterial({ material: initial, form = DEFAULT_FORMS.material }: { material: PublicMaterial; form?: SiteForm }) {
  const slug = initial.slug;
  const [material, setMaterial] = useState<PublicMaterial | null>(null);
  // Código do link: vai junto no envio do formulário, só para rastrear de onde a pessoa veio.
  const [code, setCode] = useState("");
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    let live = true;
    const usedCode = linkCode(slug);
    // Falta o formulário: quem já deixou os dados em outro formulário abre direto, se a regra do formulário deixar.
    const ask = () => {
      const showForm = () => { if (live) { setCode(usedCode); setAsking(true); } };
      if (!form.skip) { showForm(); return; }
      openWithPass(slug, usedCode).then((m) => { if (m && live) setMaterial(m); else showForm(); });
    };
    const show = (m: PublicMaterial) => {
      if (!live) return;
      if (m.needsForm) { ask(); return; }
      setMaterial(m);
    };
    const withoutToken = () => {
      if (!live) return;
      // Material livre sem formulário já chega aberto do servidor (MaterialPage); aqui é sempre "pede os dados".
      ask();
    };
    const token = accessToken(slug);
    if (!token) { withoutToken(); return () => { live = false; }; }
    unlockMaterial({ token, slug })
      .then((m) => {
        if (!live) return;
        try { localStorage.setItem(materialAccessKey(slug), token); } catch {}
        show(m);
      })
      .catch(() => {
        try { localStorage.removeItem(materialAccessKey(slug)); } catch {}
        withoutToken();
      });
    return () => { live = false; };
  }, [slug, form.skip]);

  if (material) {
    return (
      <>
        <MaterialHead material={material} />
        <MaterialContent material={material} html={material.body ?? ""} />
      </>
    );
  }
  if (!asking) return <div className={styles.loading} aria-busy="true">Abrindo o material…</div>;
  // Antes de abrir: a capa sai do cabeçalho e vai para dentro do formulário, ao lado do nome do material, como a
  // foto do produto num checkout ("você vai receber isto").
  return (
    <>
      <MaterialHead material={initial} cover={false} />
      <MaterialLeadForm
        material={initial}
        code={code}
        form={form}
        onOpen={(m) => {
          setMaterial(m);
          window.scrollTo({ top: 0 }); // o formulário ficava no meio da página: abre do começo, com os arquivos à vista
        }}
      />
    </>
  );
}

/* autocomplete dos campos conhecidos (as perguntas criadas no admin ficam sem) */
const AUTOCOMPLETE: Record<string, string> = { name: "name", email: "email", phone: "tel", company: "organization", role: "organization-title" };

// Formulário "Material" (admin > Formulários > Material): nome, e-mail, WhatsApp e as perguntas criadas no admin, que
// entram na mensagem do lead. O envio é igual ao do Diagnóstico (lead no CRM, conversão Lead na Meta e no GA4), com a
// origem do material; a resposta traz o comprovante que abre o material.
function MaterialLeadForm({ material, code, form, onOpen, preview = false }: {
  material: PublicMaterial;
  code: string;
  form: SiteForm;
  onOpen: (m: PublicMaterial) => void;
  /** prévia do admin: desenha a tela e não envia nada */
  preview?: boolean;
}) {
  const slug = material.slug;
  const t = (k: string) => form.texts[k] || DEFAULT_FORMS.material.texts[k] || "";
  // Título, texto e botão deste material (admin > Materiais > Entrega); em branco, os do formulário.
  const gate = materialGateTexts(material, { title: t("title"), text: t("text"), button: t("submit") });
  const eventIdRef = useRef<string | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const source = materialLeadSource(slug);
  const [noteBefore, noteAfter = ""] = t("note").split("{privacidade}");

  const setAnswer = (key: string, value: string | string[]) => {
    setAnswers((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) setErrors((prev) => { const copy = { ...prev }; delete copy[key]; return copy; });
  };
  const toggle = (f: FormField, option: string) => {
    if (f.type === "radio") { setAnswer(f.key, answers[f.key] === option ? "" : option); return; }
    const cur = Array.isArray(answers[f.key]) ? (answers[f.key] as string[]) : [];
    setAnswer(f.key, cur.includes(option) ? cur.filter((o) => o !== option) : [...cur, option]);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || preview) return;
    const found: Record<string, string> = {};
    for (const f of form.fields) {
      const msg = fieldError(f, answers[f.key]);
      if (msg) found[f.key] = msg;
    }
    setErrors(found);
    if (Object.keys(found).length) { trackFormError("material", Object.keys(found)); return; }
    const eventId = (eventIdRef.current ??= newEventId());
    const text = (k: string) => (typeof answers[k] === "string" ? (answers[k] as string).trim() : "");
    setBusy(true);
    setFailure("");
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event_id: eventId,
          name: text("name"),
          email: text("email"),
          phone: text("phone"),
          challenge: answersMessage(form.fields, answers),
          answers: answersList(form.fields, answers),
          visitor: getVisitorPass() || undefined,
          source,
          materialCode: code || undefined,
          website,
          attribution: getAttribution(),
        }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new UnlockError(typeof out.error === "string" && res.status < 500 ? out.error : t("error"), res.status);
      trackFormSubmit("material", out);
      eventIdRef.current = null;
      saveVisitorPass(out);
      // Conversão de material (CompleteRegistration, content_category = material), a mesma da API e do banner do blog:
      // decisão de 17/12, o Lead fica só para diagnóstico e contato. O pedido continua virando lead no CRM.
      trackSignup(eventId, "material", source, out, { material: slug });
      const token = typeof out.access === "string" ? out.access : "";
      if (!token) throw new UnlockError(t("error"), 500);
      try { localStorage.setItem(materialAccessKey(slug), token); } catch {}
      onOpen(await unlockMaterial({ token, slug }));
    } catch (err) {
      setFailure(err instanceof UnlockError ? err.message : t("error"));
      setBusy(false);
    }
  }

  return (
    <form className={styles.leadCard} onSubmit={submit} noValidate data-track-form="material">
      {/* Capa pequena (quando tem) ao lado do título do formulário, como o produto num checkout. O nome do material já
          está grande no cabeçalho logo acima, então não se repete aqui. */}
      <div className={styles.leadHead}>
        {material.coverImageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className={styles.leadItemCover}
            data-plain={material.coverTransparent ? "" : undefined}
            src={material.coverImageUrl}
            alt=""
            style={{ objectPosition: material.coverTransparent ? undefined : `50% ${material.coverImagePos ?? 50}%` }}
          />
        )}
        <div>
          <p className={styles.leadEyebrow}>{t("eyebrow")}</p>
          <h2 className={styles.leadTitle}>{gate.title}</h2>
        </div>
      </div>
      {gate.text && <p className={styles.leadText}>{gate.text}</p>}
      <div className={styles.leadFields}>
        {form.fields.map((f) => {
          const id = `material-${f.key}`;
          const err = errors[f.key];
          const described = err ? `${id}-error` : undefined;
          const label = (
            <>
              {f.label || f.short || f.key}
              {!f.required && <span className={styles.leadOptional}> (opcional)</span>}
            </>
          );
          let control: React.ReactNode;
          if (f.type === "checkboxes" || f.type === "radio") {
            const value = answers[f.key];
            control = (
              <div className={styles.leadOptions} role="group" aria-labelledby={`${id}-label`} aria-describedby={described}>
                {(f.options ?? []).map((option) => {
                  const on = Array.isArray(value) ? value.includes(option) : value === option;
                  return (
                    <button key={option} type="button" className={styles.leadOption} aria-pressed={on} onClick={() => toggle(f, option)}>
                      {option}
                    </button>
                  );
                })}
              </div>
            );
            return (
              <div key={f.key} className={styles.leadField}>
                <p id={`${id}-label`} className={styles.leadLabel}>{label}</p>
                {control}
                {err && <p id={described} className={styles.leadError}>{err}</p>}
              </div>
            );
          }
          const common = {
            id,
            className: styles.leadInput,
            "aria-invalid": err ? true : undefined,
            "aria-describedby": described,
          } as const;
          const value = typeof answers[f.key] === "string" ? (answers[f.key] as string) : "";
          if (f.type === "textarea") {
            control = <textarea {...common} rows={4} value={value} placeholder={f.placeholder} onChange={(e) => setAnswer(f.key, e.target.value)} />;
          } else if (f.type === "select") {
            control = (
              <select {...common} value={value} onChange={(e) => setAnswer(f.key, e.target.value)}>
                <option value="">{f.placeholder || "Escolha"}</option>
                {(f.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            );
          } else {
            control = (
              <input
                {...common}
                type={f.type === "email" ? "email" : f.type === "tel" ? "tel" : f.type === "number" ? "number" : "text"}
                inputMode={f.type === "tel" ? "tel" : f.type === "number" ? "numeric" : undefined}
                autoComplete={AUTOCOMPLETE[f.key]}
                value={value}
                placeholder={f.placeholder}
                maxLength={f.type === "number" ? undefined : 120}
                onChange={(e) => setAnswer(f.key, e.target.value)}
              />
            );
          }
          return (
            <div key={f.key} className={styles.leadField}>
              <label htmlFor={id} className={styles.leadLabel}>{label}</label>
              {control}
              {err && <p id={described} className={styles.leadError}>{err}</p>}
            </div>
          );
        })}
        <input className={styles.srOnly} tabIndex={-1} autoComplete="new-password" aria-hidden="true" name="kld_hp_url" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>
      <button className={styles.leadButton} type="submit" disabled={busy}>{busy ? t("sending") : gate.button}</button>
      {failure && <p className={styles.leadFailure} role="alert">{failure}</p>}
      {t("note") && (
        <p className={styles.leadNote}>
          {noteBefore}
          {t("note").includes("{privacidade}") && <Link href="/privacidade">{t("privacyLabel")}</Link>}
          {noteAfter}
        </p>
      )}
    </form>
  );
}

// Tela de /materiais. Desde 04/12/2026 ninguém digita código: o acesso é pelo link do material, que já abre no
// formulário, e o código serve só para a equipe saber de onde a pessoa veio. Esta tela sobra para os links e vídeos
// antigos que apontam para /materiais?codigo=X: ela descobre de qual material é o código e leva para lá. Sem código,
// explica onde achar o link, em vez de pedir um código que ninguém mais tem para digitar.
export function MaterialsEntry({ code = "", wanted }: { code?: string; wanted?: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    // ?material=slug: veio da página do próprio material, que agora se resolve sozinha.
    if (!code && wanted) { router.replace(`/materiais/${encodeURIComponent(wanted)}`); return; }
    if (!code) return;
    unlockMaterial({ code })
      .then((m) => router.replace(`/materiais/${encodeURIComponent(m.slug)}?${CODE_PARAM}=${encodeURIComponent(code)}`))
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, [code, wanted, router]);

  if ((code || wanted) && !error) return <p className={styles.codeText} role="status">Abrindo o material…</p>;
  return (
    <section className={styles.codeCard}>
      <p className={styles.codeEyebrow}>Materiais Kalidash</p>
      <h1 className={styles.codeTitle}>{error ? "Esse link não vale mais" : "O material abre pelo link que você recebeu"}</h1>
      <p className={styles.codeText}>
        {error
          ? "O código desse link não existe mais. Peça o link do material no post, no vídeo ou no e-mail em que ele foi divulgado."
          : "Não tem código para digitar: o link do material chega por e-mail, no post ou na descrição do vídeo. É nele que você preenche os dados e o material abre na hora."}
      </p>
      <div className={styles.notFoundActions}>
        <Link className={styles.notFoundPrimary} href="/blog">Ver o blog</Link>
        <Link className={styles.notFoundLink} href="/">Ir para o início</Link>
      </div>
    </section>
  );
}

/** Só o desenho da tela que pede os dados, para a prévia do editor do admin: nada é enviado. */
export function MaterialGatePreview({ material, form = DEFAULT_FORMS.material }: { material: PublicMaterial; form?: SiteForm }) {
  return (
    <>
      <MaterialHead material={material} cover={false} />
      <MaterialLeadForm material={material} code="" form={form} onOpen={() => {}} preview />
    </>
  );
}
