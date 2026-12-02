"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { config } from "../home/content";
import { getAttribution, newEventId, trackSignup } from "@/lib/tracking";
import { trackFormError } from "@/lib/sessionTracker";
import type { NewsletterCta } from "@/lib/newsletterCtas";
import { DEFAULT_FORMS, fieldError, fieldOf, type SiteForm } from "@/lib/siteForms";
import styles from "./newsletter.module.css";

/* CTA "receber os conteúdos por e-mail" (jornada J3 do mapa de CTAs). Pede só nome e e-mail e envia pela mesma captura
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
};

export default function NewsletterSignup({ placement, variant = "band", origem, cta, titulo, botao, feito, onSent, form: formConfig = DEFAULT_FORMS.newsletter }: Props) {
  const [status, setStatus] = useState<Status>("idle");
  const [errors, setErrors] = useState<{ name?: string; email?: string }>({});
  const eventIdRef = useRef<string | null>(null);
  const nameField = fieldOf(formConfig, "name") ?? DEFAULT_FORMS.newsletter.fields[0];
  const emailField = fieldOf(formConfig, "email") ?? DEFAULT_FORMS.newsletter.fields[1];
  const text = (k: string) => formConfig.texts[k] ?? DEFAULT_FORMS.newsletter.texts[k] ?? "";
  const [noteBefore, noteAfter = ""] = text("note").split("{privacidade}");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "sending") return;
    const form = new FormData(e.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const email = String(form.get("email") ?? "").trim();
    const next: typeof errors = {};
    const nameError = fieldError(nameField, name);
    const emailError = fieldError(emailField, email);
    if (nameError) next.name = nameError;
    if (emailError) next.email = emailError;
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
          website: String(form.get("website") ?? ""),
          event_id: eventId,
          attribution: getAttribution(),
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const out = await res.json().catch(() => ({}));
      eventIdRef.current = null;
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
      <form className={styles.form} onSubmit={onSubmit} noValidate data-track-form={`newsletter_${placement}`}>
        <label className={styles.field}>
          <span>{nameField.label}</span>
          <input name="name" autoComplete="name" placeholder={nameField.placeholder} aria-invalid={!!errors.name} />
          {errors.name && <small role="alert">{errors.name}</small>}
        </label>
        <label className={styles.field}>
          <span>{emailField.label}</span>
          <input name="email" type="email" inputMode="email" autoComplete="email" placeholder={emailField.placeholder} aria-invalid={!!errors.email} />
          {errors.email && <small role="alert">{errors.email}</small>}
        </label>
        {/* honeypot: fica fora da tela, só robô preenche */}
        <input className={styles.trap} name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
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
      <aside className={styles.compact} data-block="newsletter" data-placement={placement} aria-labelledby={`news-${placement}`}>
        <p id={`news-${placement}`} className={styles.compactTitle}>
          {titulo ?? cta?.title ?? "Receba os próximos artigos no seu e-mail"}
          {(cta?.text ?? "Um e-mail a cada quinze dias, sobre IA aplicada à operação.") && (
            <small>{cta?.text ?? "Um e-mail a cada quinze dias, sobre IA aplicada à operação."}</small>
          )}
        </p>
        {form}
      </aside>
    );

  return (
    <section className={styles.band} data-block="newsletter" data-placement={placement} aria-labelledby={`news-${placement}`}>
      <div className={styles.copy}>
        {(cta?.eyebrow ?? "Newsletter") && <p className={styles.eyebrow}>{cta?.eyebrow ?? "Newsletter"}</p>}
        <h2 id={`news-${placement}`} className={styles.title}>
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
