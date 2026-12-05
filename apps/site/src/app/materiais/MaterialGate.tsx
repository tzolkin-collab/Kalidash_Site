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

// O código liberado fica salvo no navegador, por material, para a pessoa não digitar de novo ao voltar.
export const codeKey = (slug: string) => `kalidash-material:${slug}`;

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

// Página de um material que ainda não abriu: por código e/ou pedindo os dados antes (formulário "Material").
//   1. Com comprovante (do formulário desta página ou do banner do blog, salvo no navegador ou no #acesso=): abre.
//   2. Por código: confere o código salvo; sem ele (ou com um que não vale mais), manda para a tela de código.
//   3. Pede os dados: mostra o formulário; o envio vira lead e devolve o comprovante, que abre o material na hora.
export function GatedMaterial({ material: initial, form = DEFAULT_FORMS.material }: { material: PublicMaterial; form?: SiteForm }) {
  const router = useRouter();
  const slug = initial.slug;
  const [material, setMaterial] = useState<PublicMaterial | null>(null);
  // Código conferido (material por código que ainda pede os dados): vai junto no envio do formulário.
  const [code, setCode] = useState("");
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    let live = true;
    const toCodeScreen = () => router.replace(`/materiais?material=${encodeURIComponent(slug)}`);
    // Falta o formulário: quem já deixou os dados em outro formulário abre direto, se a regra do formulário deixar.
    const ask = (usedCode = "") => {
      const showForm = () => { if (live) { setCode(usedCode); setAsking(true); } };
      if (!form.skip) { showForm(); return; }
      openWithPass(slug, usedCode).then((m) => { if (m && live) setMaterial(m); else showForm(); });
    };
    const show = (m: PublicMaterial, usedCode = "") => {
      if (!live) return;
      if (m.needsForm) { ask(usedCode); return; }
      setMaterial(m);
    };
    const withoutToken = () => {
      if (!live) return;
      if (initial.access !== "CODE") { ask(); return; }
      let saved = "";
      try { saved = localStorage.getItem(codeKey(slug)) || ""; } catch {}
      if (!saved) { toCodeScreen(); return; }
      unlockMaterial({ code: saved, slug })
        .then((m) => show(m, saved))
        .catch(() => {
          try { localStorage.removeItem(codeKey(slug)); } catch {}
          toCodeScreen();
        });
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
  }, [slug, initial.access, router, form.skip]);

  if (material) {
    return (
      <>
        <MaterialHead material={material} />
        <MaterialContent material={material} html={material.body ?? ""} />
      </>
    );
  }
  if (!asking) return <div className={styles.loading} aria-busy="true">Abrindo o material…</div>;
  return (
    <>
      <MaterialHead material={initial} />
      <MaterialLeadForm
        slug={slug}
        code={code}
        form={form}
        onOpen={(m) => {
          setMaterial(m);
          window.scrollTo({ top: 0 }); // o formulário ficava no meio da página: abre do começo, com os arquivos à vista
        }}
        onWrongCode={() => {
          try { localStorage.removeItem(codeKey(slug)); } catch {}
          router.replace(`/materiais?material=${encodeURIComponent(slug)}`);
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
function MaterialLeadForm({ slug, code, form, onOpen, onWrongCode }: {
  slug: string;
  code: string;
  form: SiteForm;
  onOpen: (m: PublicMaterial) => void;
  onWrongCode: () => void;
}) {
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
      if (res.status === 403) { onWrongCode(); return; }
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

// Tela de código (/materiais): o código sozinho já leva ao material dono dele.
// Os textos de cima, o rótulo e o exemplo do campo vêm de admin > Formulários > Código do material; título, texto e
// botão, de Materiais > Tela de código.
export function CodeScreen({ settings, wanted, form = DEFAULT_FORMS["material-codigo"] }: { settings: MaterialSettings; wanted?: string; form?: SiteForm }) {
  const field = fieldOf(form, "code") ?? DEFAULT_FORMS["material-codigo"].fields[0];
  const text = (k: string) => form.texts[k] || DEFAULT_FORMS["material-codigo"].texts[k];
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const m = await unlockMaterial({ code });
      try { localStorage.setItem(codeKey(m.slug), code.trim()); } catch {}
      router.push(`/materiais/${encodeURIComponent(m.slug)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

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
