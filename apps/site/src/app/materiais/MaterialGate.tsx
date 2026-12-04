"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MaterialContent, MaterialHead } from "./MaterialView";
import { MATERIAL_ACCESS_HASH, materialAccessKey, materialLeadSource, type MaterialSettings, type PublicMaterial } from "@/lib/materials";
import { DEFAULT_FORMS, answersList, answersMessage, fieldError, fieldOf, type Answers, type FormField, type SiteForm } from "@/lib/siteForms";
import { getVisitorPass, saveVisitorPass } from "@/lib/visitor";
import { getAttribution, newEventId, trackLead } from "@/lib/tracking";
import { trackFormError, trackSessionEvent } from "@/lib/sessionTracker";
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
        trackSessionEvent("cta_click", { label: "Material aberto com cadastro anterior", href: `/materiais/${slug}` }, true);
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
function MaterialLeadForm({ material, code, form, onOpen }: {
  material: PublicMaterial;
  code: string;
  form: SiteForm;
  onOpen: (m: PublicMaterial) => void;
}) {
  const slug = material.slug;
  const t = (k: string) => form.texts[k] || DEFAULT_FORMS.material.texts[k] || "";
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
    if (busy) return;
    const found: Record<string, string> = {};
    for (const f of form.fields) {
      const msg = fieldError(f, answers[f.key]);
      if (msg) found[f.key] = msg;
    }
    setErrors(found);
    if (Object.keys(found).length) { trackFormError("material", Object.keys(found)); return; }
    trackSessionEvent("form_submit", { form: "material" }, true);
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
      eventIdRef.current = null;
      saveVisitorPass(out);
      trackLead(eventId, "material", out, { lead_source: source, material: slug });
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
      {/* O que a pessoa vai receber: capa (quando tem) e nome do material, como o produto num checkout. */}
      <div className={styles.leadItem} data-has-cover={material.coverImageUrl ? "" : undefined}>
        {material.coverImageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className={styles.leadItemCover}
            src={material.coverImageUrl}
            alt=""
            style={{ objectPosition: `50% ${material.coverImagePos ?? 50}%` }}
          />
        )}
        <div className={styles.leadItemText}>
          <span className={styles.leadItemLabel}>Você vai receber</span>
          <strong className={styles.leadItemTitle}>{material.title}</strong>
        </div>
      </div>
      <p className={styles.leadEyebrow}>{t("eyebrow")}</p>
      <h2 className={styles.leadTitle}>{t("title")}</h2>
      {t("text") && <p className={styles.leadText}>{t("text")}</p>}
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
        <input className={styles.srOnly} tabIndex={-1} autoComplete="off" aria-hidden="true" name="website" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>
      <button className={styles.leadButton} type="submit" disabled={busy}>{busy ? t("sending") : t("submit")}</button>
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

// Tela de código (/materiais): sobra só para links e vídeos antigos. O funil novo manda o link do material com o
// código (?codigo=) e a pessoa só preenche os dados; /materiais?codigo=X também abre direto, sem digitar.
// Os textos de cima, o rótulo e o exemplo do campo vêm de admin > Formulários > Código do material; título, texto e
// botão, de Materiais > Tela de código.
export function CodeScreen({ settings, wanted, initialCode = "", form = DEFAULT_FORMS["material-codigo"] }: { settings: MaterialSettings; wanted?: string; initialCode?: string; form?: SiteForm }) {
  const field = fieldOf(form, "code") ?? DEFAULT_FORMS["material-codigo"].fields[0];
  const text = (k: string) => form.texts[k] || DEFAULT_FORMS["material-codigo"].texts[k];
  const router = useRouter();
  const [code, setCode] = useState(initialCode);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // O código leva ao material dono dele, que abre no formulário com o código no link (o lead guarda a origem).
  async function open(value: string) {
    const v = value.trim();
    if (!v) return;
    setBusy(true);
    setError("");
    try {
      const m = await unlockMaterial({ code: v });
      router.replace(`/materiais/${encodeURIComponent(m.slug)}?${CODE_PARAM}=${encodeURIComponent(v)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!busy) void open(code);
  }
  const autoOpened = useRef(false);
  useEffect(() => {
    if (!initialCode || autoOpened.current) return;
    autoOpened.current = true;
    void open(initialCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCode]);

  return (
    <form className={styles.codeCard} onSubmit={submit} data-track-form="material_codigo">
      <p className={styles.codeEyebrow}>{wanted ? text("eyebrowLocked") : text("eyebrow")}</p>
      <h1 className={styles.codeTitle}>{settings.gateTitle}</h1>
      <p className={styles.codeText}>{settings.gateText}</p>
      <label className={styles.srOnly} htmlFor="material-code">{field.label}</label>
      <input
        id="material-code"
        className={styles.codeInput}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder={field.placeholder}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        autoFocus
        maxLength={60}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "material-code-error" : undefined}
      />
      <button className={styles.codeButton} type="submit" disabled={busy || !code.trim()}>
        {busy ? text("sending") : settings.buttonLabel}
      </button>
      {error && <p id="material-code-error" className={styles.codeError} role="alert">{error}</p>}
    </form>
  );
}
