"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { config } from "../home/content";
import { getAttribution, newEventId, trackSignup } from "@/lib/tracking";
import { trackFormError, trackFormSubmit } from "@/lib/sessionTracker";
import type { NewsletterCta } from "@/lib/newsletterCtas";
import { DEFAULT_FORMS, answersList, fieldError, type Answers, type FormField, type SiteForm } from "@/lib/siteForms";
import { getVisitorPass, saveVisitorPass } from "@/lib/visitor";
import styles from "./newsletter.module.css";

/* CTA "receber os conteúdos por e-mail" (jornada J3 do mapa de CTAs). Pede nome e e-mail (mais as perguntas novas
 * criadas no admin, em Formulários > Inscrição na newsletter, que ficam guardadas na inscrição) e envia pela mesma captura
 * do site (POST /api/leads -> /api/public/leads), com a origem "blog-newsletter": a API grava na lista da newsletter
 * (não vira lead no CRM), aceita sem WhatsApp e não conta como conversão Lead da mídia paga. A inscrição tem conversão própria (trackSignup):
 * CompleteRegistration na Meta e sign_up no GA4, com content_category "material" no bloco de material gratuito e
 * "newsletter" nos demais, e o mesmo event_id da API de Conversões. */

type Status = "idle" | "sending" | "sent" | "error";

/* Variantes: "band" (faixa Limestone no fim do /blog e do artigo), "compact" (quadro no topo do artigo, sobre o Imperial,
 * como o CTA ao lado do título nos blogs de referência) e "material" (dentro do bloco "Material gratuito" dos artigos longos,
 * no lugar do formulário original, que o filtro de HTML descarta). Os textos e o liga/desliga vêm do admin (Newsletter >
 * CTAs do site) em `cta`; titulo, botao e feito, quando passados, valem por cima (o banner de material monta o "feito"
 * com o link). CTA desligado não aparece. */
type Props = {
  placement: "blog" | "artigo" | "topo" | "material";
  variant?: "band" | "compact" | "material";
  /* sufixo da origem da inscrição, ex.: o endereço do material que o banner entrega */
  origem?: string;
  /** textos e liga/desliga deste lugar (lib/newsletterCtas.ts) */
  cta?: NewsletterCta;
  titulo?: string;
  botao?: string;
  feito?: ReactNode;
  /* resposta da API depois da inscrição (o banner de material lê o comprovante em `access`) */
  onSent?: (out: Record<string, unknown>) => void;
  /** rótulos, exemplos e mensagens dos campos (admin > Formulários > Inscrição na newsletter) */
  form?: SiteForm;
  /** distingue este formulário de outro do mesmo lugar na mesma página (bloco de formulário no meio do artigo): entra nos ids */
  uid?: string;
};

export default function NewsletterSignup({ placement, variant = "band", origem, cta, titulo, botao, feito, onSent, form: formConfig = DEFAULT_FORMS.newsletter, uid }: Props) {
  const pid = uid ? `${placement}-${uid}` : placement;
  const [status, setStatus] = useState<Status>("idle");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [answers, setAnswers] = useState<Answers>({});
  const eventIdRef = useRef<string | null>(null);
  const fields = formConfig.fields.length ? formConfig.fields : DEFAULT_FORMS.newsletter.fields;
  // Perguntas além de nome e e-mail: o formulário deixa de caber numa linha (data-extra no <form>).
  const extra = fields.some((f) => f.key !== "name" && f.key !== "email");
  const text = (k: string) => formConfig.texts[k] ?? DEFAULT_FORMS.newsletter.texts[k] ?? "";
  const [noteBefore, noteAfter = ""] = text("note").split("{privacidade}");

  const setAnswer = (key: string, value: string | string[]) => {
    setAnswers((a) => ({ ...a, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: "" } : e));
  };
  const toggle = (f: FormField, option: string) => {
    if (f.type === "radio") return setAnswer(f.key, answers[f.key] === option ? "" : option);
    const now = Array.isArray(answers[f.key]) ? (answers[f.key] as string[]) : [];
    setAnswer(f.key, now.includes(option) ? now.filter((o) => o !== option) : [...now, option]);
  };

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "sending") return;
    const form = new FormData(e.currentTarget);
    const one = (key: string) => (typeof answers[key] === "string" ? (answers[key] as string).trim() : "");
    const name = one("name");
    const email = one("email");
    const next: Record<string, string> = {};
    for (const f of fields) {
      const err = fieldError(f, answers[f.key]);
      if (err) next[f.key] = err;
    }
    setErrors(next);
    if (Object.keys(next).length) {
      trackFormError(`newsletter_${placement}`, Object.keys(next));
      return;
    }
    setStatus("sending");
    const eventId = (eventIdRef.current ??= newEventId());
    try {
      const source = `blog-newsletter-${placement}${origem ? `-${origem}` : ""}`;
      const res = await fetch(config.leadEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          source,
          answers: answersList(fields, answers),
          website: String(form.get("kld_hp_url") ?? ""),
          event_id: eventId,
          attribution: getAttribution(),
          visitor: getVisitorPass() || undefined,
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const out = await res.json().catch(() => ({}));
      trackFormSubmit(`newsletter_${placement}`, out);
      eventIdRef.current = null;
      saveVisitorPass(out);
      onSent?.(out);
      setStatus("sent");
      trackSignup(eventId, placement === "material" ? "material" : "newsletter", source, out, { placement });
    } catch {
      setStatus("error");
    }
  }

  if (cta && !cta.enabled && variant !== "material") return null;

  const form =
    status === "sent" ? (
      <p className={styles.done} role="status">
        {feito ?? cta?.done ?? "Inscrição feita. Os próximos conteúdos chegam no seu e-mail."}
      </p>
    ) : (
      <form className={styles.form} data-extra={extra ? "" : undefined} onSubmit={onSubmit} noValidate data-track-form={`newsletter_${placement}`}>
        {fields.map((f) => {
          const id = `news-${pid}-${f.key}`;
          const err = errors[f.key];
          const label = (
            <>
              {f.label || f.short || f.key}
              {!f.required && <em> (opcional)</em>}
            </>
          );
          if (f.type === "checkboxes" || f.type === "radio") {
            const value = answers[f.key];
            return (
              <div key={f.key} className={`${styles.field} ${styles.wide}`}>
                <span id={`${id}-label`}>{label}</span>
                <div className={styles.options} role="group" aria-labelledby={`${id}-label`}>
                  {(f.options ?? []).map((option) => {
                    const on = Array.isArray(value) ? value.includes(option) : value === option;
                    return (
                      <button key={option} type="button" className={styles.option} aria-pressed={on} onClick={() => toggle(f, option)}>
                        {option}
                      </button>
                    );
                  })}
                </div>
                {err && <small role="alert">{err}</small>}
              </div>
            );
          }
          const value = typeof answers[f.key] === "string" ? (answers[f.key] as string) : "";
          const common = { name: f.key, value, "aria-invalid": !!err } as const;
          let control: ReactNode;
          if (f.type === "textarea") {
            control = <textarea {...common} rows={3} placeholder={f.placeholder} onChange={(e) => setAnswer(f.key, e.target.value)} />;
          } else if (f.type === "select") {
            control = (
              <select {...common} onChange={(e) => setAnswer(f.key, e.target.value)}>
                <option value="">{f.placeholder || "Escolha"}</option>
                {(f.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            );
          } else {
            control = (
              <input
                {...common}
                type={f.type === "email" ? "email" : f.type === "tel" ? "tel" : f.type === "number" ? "number" : "text"}
                inputMode={f.type === "email" ? "email" : f.type === "tel" ? "tel" : f.type === "number" ? "numeric" : undefined}
                autoComplete={f.key === "name" ? "name" : f.key === "email" ? "email" : f.type === "tel" ? "tel" : undefined}
                placeholder={f.placeholder}
                maxLength={f.type === "number" ? undefined : 160}
                onChange={(e) => setAnswer(f.key, e.target.value)}
              />
            );
          }
          return (
            <label key={f.key} className={`${styles.field} ${f.type === "textarea" ? styles.wide : ""}`} data-custom={f.key !== "name" && f.key !== "email" ? "" : undefined}>
              <span>{label}</span>
              {control}
              {err && <small role="alert">{err}</small>}
            </label>
          );
        })}
        {/* honeypot: fica fora da tela, só robô preenche (nome não semântico para evitar autofill do navegador) */}
        <input className={styles.trap} name="kld_hp_url" tabIndex={-1} autoComplete="new-password" aria-hidden="true" />
        <button type="submit" className={styles.submit} disabled={status === "sending"}>
          {status === "sending" ? text("sending") : (botao ?? cta?.button ?? "Quero receber")}
        </button>
        <p className={styles.note}>
          {status === "error" ? (
            <span role="alert">{text("error")}</span>
          ) : (
            <>
              {noteBefore}
              {text("note").includes("{privacidade}") && <Link href="/privacidade">{text("privacyLabel")}</Link>}
              {noteAfter}
            </>
          )}
        </p>
      </form>
    );

  if (variant === "material") return <div className={styles.material} data-block="newsletter" data-placement={placement}>{form}</div>;

  if (variant === "compact")
    return (
      <aside className={styles.compact} data-block="newsletter" data-placement={placement} aria-labelledby={`news-${pid}`}>
        <p id={`news-${pid}`} className={styles.compactTitle}>
          {titulo ?? cta?.title ?? "Receba os próximos artigos no seu e-mail"}
          {(cta?.text ?? "Um e-mail a cada quinze dias, sobre IA aplicada à operação.") && (
            <small>{cta?.text ?? "Um e-mail a cada quinze dias, sobre IA aplicada à operação."}</small>
          )}
        </p>
        {form}
      </aside>
    );

  return (
    <section className={styles.band} data-block="newsletter" data-placement={placement} aria-labelledby={`news-${pid}`}>
      <div className={styles.copy}>
        {(cta?.eyebrow ?? "Newsletter") && <p className={styles.eyebrow}>{cta?.eyebrow ?? "Newsletter"}</p>}
        <h2 id={`news-${pid}`} className={styles.title}>
          {titulo ?? cta?.title ?? "Receba os próximos conteúdos por e-mail."}
        </h2>
        <p className={styles.lead}>
          {cta?.text ?? "Um e-mail a cada quinze dias com os novos artigos, cases e materiais sobre IA aplicada à operação."}
        </p>
      </div>
      {form}
    </section>
  );
}
