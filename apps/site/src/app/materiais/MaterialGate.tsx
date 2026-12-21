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

// Código do material (?codigo=X). No material "por código" ele é a senha: sem um código válido o material não abre.
// Vai no link que a Kalidash manda ou é digitado na página do material ou na galeria; fica no lead como "Código X".
// Fica salvo no navegador, por material, para a pessoa não precisar dele de novo ao voltar.
export const codeKey = (slug: string) => `kalidash-material:${slug}`;
export const CODE_PARAM = "codigo";
function saveCode(slug: string, code: string) {
  try { localStorage.setItem(codeKey(slug), code); } catch {}
}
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
//   2. Material por código: precisa de um código válido (do link, salvo no navegador ou digitado aqui) antes do
//      formulário. Código que não é deste material volta para a tela de código.
//   3. Mostra o formulário; o código vai junto no envio. O envio vira lead e devolve o comprovante, que abre o material.
export function GatedMaterial({ material: initial, form = DEFAULT_FORMS.material }: { material: PublicMaterial; form?: SiteForm }) {
  const slug = initial.slug;
  const [material, setMaterial] = useState<PublicMaterial | null>(null);
  // Código do link: vai junto no envio do formulário, só para rastrear de onde a pessoa veio.
  const [code, setCode] = useState("");
  const [asking, setAsking] = useState(false);
  // Material por código sem código válido: mostra a tela que pede o código (com o erro, se o do link não vale).
  const [needCode, setNeedCode] = useState<{ error: string } | null>(null);
  const askRef = useRef<(code: string) => void>(() => {});
  const byCode = initial.access === "CODE";

  useEffect(() => {
    let live = true;
    // Falta o formulário: quem já deixou os dados em outro formulário abre direto, se a regra do formulário deixar.
    const ask = (usedCode: string) => {
      const showForm = () => { if (live) { setCode(usedCode); setNeedCode(null); setAsking(true); } };
      if (!form.skip) { showForm(); return; }
      openWithPass(slug, usedCode).then((m) => { if (m && live) setMaterial(m); else showForm(); });
    };
    askRef.current = ask;
    // No material por código, confere o código antes de pedir os dados; no livre, pede os dados direto.
    const start = () => {
      const usedCode = linkCode(slug);
      if (!byCode) { ask(usedCode); return; }
      if (!usedCode) { if (live) setNeedCode({ error: "" }); return; }
      unlockMaterial({ code: usedCode, slug })
        .then(() => ask(usedCode))
        .catch(() => {
          try { localStorage.removeItem(codeKey(slug)); } catch {}
          if (live) setNeedCode({ error: "Esse código não abre este material. Confira e digite de novo." });
        });
    };
    const show = (m: PublicMaterial) => {
      if (!live) return;
      if (m.needsForm) { start(); return; }
      setMaterial(m);
    };
    const withoutToken = () => {
      if (!live) return;
      start();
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
  }, [slug, form.skip, byCode]);

  if (material) {
    return (
      <>
        <MaterialHead material={material} />
        <MaterialContent material={material} html={material.body ?? ""} />
      </>
    );
  }
  if (needCode) {
    return (
      <>
        <MaterialHead material={initial} cover={false} />
        <MaterialCodeForm
          slug={slug}
          error={needCode.error}
          onValid={(valid) => {
            saveCode(slug, valid);
            const url = new URL(window.location.href);
            url.searchParams.set(CODE_PARAM, valid);
            window.history.replaceState(null, "", url.pathname + url.search);
            askRef.current(valid);
          }}
        />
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

// Tela do material por código sem código válido: a pessoa digita o código que recebeu. Confere na API (que só aceita
// um código deste material) e devolve o código para o formulário.
function MaterialCodeForm({ slug, error: initialError, onValid }: { slug: string; error: string; onValid: (code: string) => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const code = value.trim();
    if (!code || busy) { if (!code) setError("Digite o código do material."); return; }
    setBusy(true);
    setError("");
    try {
      await unlockMaterial({ code, slug });
      onValid(code);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Código não encontrado. Confira e tente de novo.");
      setBusy(false);
    }
  }
  return (
    <form className={styles.leadCard} onSubmit={submit} noValidate data-track-form="material-codigo">
      <p className={styles.leadEyebrow}>Material com código</p>
      <h2 className={styles.leadTitle}>Digite o código para abrir</h2>
      <p className={styles.leadText}>Este material abre com o código que você recebeu no link, no post ou no e-mail da Kalidash.</p>
      <div className={styles.leadField}>
        <label htmlFor="material-code" className={styles.leadLabel}>Código</label>
        <input
          id="material-code"
          className={styles.leadInput}
          value={value}
          onChange={(e) => { setValue(e.target.value); if (error) setError(""); }}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={60}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "material-code-error" : undefined}
        />
        {error && <p id="material-code-error" className={styles.leadError} role="alert">{error}</p>}
      </div>
      <button className={styles.leadButton} type="submit" disabled={busy}>{busy ? "Conferindo…" : "Abrir material"}</button>
    </form>
  );
}

// Campo "Abrir com código" da galeria (e da tela de código que não vale): leva a /materiais?codigo=X, que descobre de
// qual material é o código e abre a página dele já com o código.
export function OpenWithCode({ error = "", tone = "dark" }: { error?: string; tone?: "dark" | "gallery" }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [msg, setMsg] = useState(error);
  return (
    <form
      className={tone === "gallery" ? styles.galleryCodeForm : styles.codeForm}
      onSubmit={(e) => {
        e.preventDefault();
        const code = value.trim().slice(0, 60);
        if (!code) { setMsg("Digite o código do material."); return; }
        router.push(`/materiais?${CODE_PARAM}=${encodeURIComponent(code)}`);
      }}
      noValidate
      data-track-form="materiais-codigo"
    >
      <label htmlFor={`abrir-codigo-${tone}`} className={tone === "gallery" ? styles.galleryCodeLabel : styles.srOnly}>Abrir com código</label>
      <div className={styles.codeRow}>
        <input
          id={`abrir-codigo-${tone}`}
          className={styles.codeInput}
          value={value}
          onChange={(e) => { setValue(e.target.value); if (msg) setMsg(""); }}
          placeholder="Digite o código"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={60}
          aria-invalid={msg ? true : undefined}
        />
        <button className={styles.codeButton} type="submit">Abrir</button>
      </div>
      {msg && <p className={styles.codeError} role="alert">{msg}</p>}
    </form>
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

// Tela de /materiais?codigo=X: descobre de qual material é o código (o campo "Abrir com código" da galeria e os links
// antigos caem aqui) e leva para a página dele, já com o código. Código que não existe volta com o campo para tentar de
// novo.
export function MaterialsEntry({ code = "", wanted }: { code?: string; wanted?: string }) {
  const router = useRouter();
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setError("");
    // ?material=slug: veio da página do próprio material, que agora se resolve sozinha.
    if (!code && wanted) { router.replace(`/materiais/${encodeURIComponent(wanted)}`); return; }
    if (!code) return;
    unlockMaterial({ code })
      .then((m) => { if (active) router.replace(`/materiais/${encodeURIComponent(m.slug)}?${CODE_PARAM}=${encodeURIComponent(code)}`); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : String(err)); });
    return () => { active = false; };
  }, [code, wanted, router]);

  if ((code || wanted) && !error) return <p className={styles.codeText} role="status">Abrindo o material…</p>;
  return (
    <section className={styles.codeCard}>
      <p className={styles.codeEyebrow}>Materiais Kalidash</p>
      <h1 className={styles.codeTitle}>{error ? "Esse código não abre nenhum material" : "Abrir material com código"}</h1>
      <p className={styles.codeText}>
        {error
          ? "Confira o código que veio no link, no post ou no e-mail e digite de novo."
          : "Digite o código que você recebeu da Kalidash para abrir o material."}
      </p>
      <OpenWithCode />
      <div className={styles.notFoundActions}>
        <Link className={styles.notFoundLink} href="/materiais">Ver todos os materiais</Link>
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
