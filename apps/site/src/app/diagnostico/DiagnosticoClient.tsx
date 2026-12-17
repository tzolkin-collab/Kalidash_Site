"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { getAttribution, newEventId, trackLead } from "@/lib/tracking";
import { trackFormError, trackFormStep, trackFormSubmit } from "@/lib/sessionTracker";
import type { FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import styles from "./diagnostico.module.css";
import BrandLogo from "../components/BrandLogo";
import CasesCarousel from "./CasesCarousel";
import { fraunces } from "../solucoes/kit-font";
import { config } from "../home/content";
import { ArrowLeft, ArrowRight, WhatsApp } from "../home/icons";
import { INTERESTS } from "../institucional/interests";
import { DEFAULT_FORMS, answersList, answersMessage, fieldError, type Answers, type FormField, type SiteForm } from "@/lib/siteForms";
import { getVisitorPass, saveVisitorPass } from "@/lib/visitor";

type Status = "idle" | "sending" | "sent" | "error";

/* Nome de cada etapa na sessão do site (lib/sessionTracker.ts): diz até onde foi quem não enviou. Etapa a mais
 * (formulário com mais etapas no futuro) entra como "etapa-N". */
const STEP_NAMES = ["", "contato", "empresa", "objetivos"] as const;
const stepName = (n: number) => STEP_NAMES[n] ?? `etapa-${n}`;

/* autocomplete dos campos conhecidos (as perguntas novas ficam sem) */
const AUTOCOMPLETE: Record<string, string> = { name: "name", email: "email", phone: "tel", company: "organization", role: "organization-title" };
const noSubscribe = () => () => {};

/* Formulário do diagnóstico em etapas. As perguntas, a ordem, as etapas e os textos vêm do admin (Formulários >
 * Diagnóstico, apps/api/internal/siteforms); sem a API, o padrão de lib/siteForms.ts. Nome, e-mail e WhatsApp vão
 * para a pessoa; o resto entra na mensagem do lead, uma resposta por bloco ("Empresa: ..."), como antes. */
export default function DiagnosticoClient({ form = DEFAULT_FORMS.diagnostico }: { form?: SiteForm }) {
  const router = useRouter();
  /* Id deste envio: o mesmo nas novas tentativas (a API não duplica o lead), um novo depois do sucesso. */
  const eventIdRef = useRef<string | null>(null);
  const totalSteps = Math.max(1, form.steps || 1);
  const t = (k: string) => form.texts[k] ?? DEFAULT_FORMS.diagnostico.texts[k] ?? "";
  const [step, setStep] = useState<number>(1);
  const [status, setStatus] = useState<Status>("idle");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [answers, setAnswers] = useState<Answers>({});
  const [website, setWebsite] = useState("");
  /* Assunto vindo do CTA da página (?interesse=spectra). Só chaves conhecidas; o resto é ignorado. */
  const urlInterest = useSyncExternalStore<string | null>(
    noSubscribe,
    () => {
      const key = new URLSearchParams(window.location.search).get("interesse");
      return key && key in INTERESTS ? key : null;
    },
    () => null,
  );
  const [interestDismissed, setInterestDismissed] = useState(false);
  const interest = interestDismissed ? null : urlInterest;

  const fieldsOf = (n: number) => form.fields.filter((f) => (totalSteps > 1 ? (f.step ?? 1) === n : true));

  function handleBackNav(e: React.MouseEvent) {
    e.preventDefault();
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  }

  function clearError(key: string) {
    if (!errors[key]) return;
    setErrors((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
  }

  function setAnswer(key: string, value: string | string[]) {
    setAnswers((prev) => ({ ...prev, [key]: value }));
    clearError(key);
  }

  function toggleOption(f: FormField, option: string) {
    if (f.type === "radio") {
      setAnswer(f.key, answers[f.key] === option ? "" : option);
      return;
    }
    const cur = Array.isArray(answers[f.key]) ? (answers[f.key] as string[]) : [];
    setAnswer(f.key, cur.includes(option) ? cur.filter((o) => o !== option) : [...cur, option]);
  }

  function validateStep(currentStep: number): boolean {
    const nextErrors: Record<string, string> = {};
    for (const f of fieldsOf(currentStep)) {
      const msg = fieldError(f, answers[f.key]);
      if (msg) nextErrors[f.key] = msg;
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) trackFormError("diagnostico", Object.keys(nextErrors));
    return Object.keys(nextErrors).length === 0;
  }

  function handleNext() {
    if (validateStep(step)) {
      const next = Math.min(step + 1, totalSteps);
      trackFormStep("diagnostico", stepName(next));
      setStep(next);
    }
  }

  function handlePrev() {
    setErrors({});
    setStep((prev) => Math.max(prev - 1, 1));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!validateStep(step)) return;

    const attribution = getAttribution();
    if (interest) attribution.interest = interest;
    const eventId = (eventIdRef.current ??= newEventId());
    const text = (k: string) => (typeof answers[k] === "string" ? (answers[k] as string).trim() : "");
    const payload = {
      event_id: eventId,
      name: text("name"),
      email: text("email"),
      phone: text("phone"),
      challenge: [interest ? `Assunto: ${INTERESTS[interest]}` : "", answersMessage(form.fields, answers)].filter(Boolean).join("\n\n"),
      answers: [...(interest ? [{ key: "interest", label: "Assunto", value: INTERESTS[interest] }] : []), ...answersList(form.fields, answers)],
      source: "site-pagina-diagnostico",
      website,
      attribution,
      visitor: getVisitorPass() || undefined,
    };

    setStatus("sending");
    try {
      const res = await fetch(config.leadEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(String(res.status));
      const out = await res.json().catch(() => ({}));
      trackFormSubmit("diagnostico", out);
      setStatus("sent");
      eventIdRef.current = null;
      saveVisitorPass(out);
      trackLead(eventId, "diagnostico", out, {
        lead_source: "site-pagina-diagnostico",
        goals: Array.isArray(answers.goals) ? answers.goals : [],
        team_size: text("teamSize"),
      });
    } catch {
      setStatus("error");
    }
  }

  /* Campos de uma etapa: os de texto em sequência ficam juntos (fieldsStack); caixas e botões de opção usam a lista
   * de objetivos; texto longo fica com o espaço do antigo campo "desafio". */
  function renderFields(fields: FormField[]) {
    const blocks: React.ReactNode[] = [];
    let stack: React.ReactNode[] = [];
    const flush = () => {
      if (stack.length) blocks.push(<div key={`stack-${blocks.length}`} className={styles.fieldsStack}>{stack}</div>);
      stack = [];
    };
    for (const f of fields) {
      const id = `f-${f.key}`;
      const err = errors[f.key];
      const label = f.label ? (
        <label htmlFor={id} className={styles.fieldLabel}>
          {f.label}{" "}
          {f.required ? <span className={styles.requiredMark}>*</span> : <span className={styles.optionalTag}>(opcional)</span>}
        </label>
      ) : null;
      if (f.type === "checkboxes" || f.type === "radio") {
        flush();
        const value = answers[f.key];
        blocks.push(
          <div key={f.key}>
            {f.label && (
              <p id={id} className={styles.fieldLabel} style={{ marginTop: "var(--s-5)" }}>
                {f.label} {f.required ? <span className={styles.requiredMark}>*</span> : <span className={styles.optionalTag}>(opcional)</span>}
              </p>
            )}
            <div
              className={`${styles.goalsList} ${err ? styles.goalsListError : ""}`}
              role="group"
              aria-label={f.label || f.short || f.key}
              style={f.label ? { marginTop: 12 } : undefined}
            >
              {(f.options ?? []).map((option) => {
                const isSelected = Array.isArray(value) ? value.includes(option) : value === option;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => toggleOption(f, option)}
                    className={`${styles.goalItem} ${isSelected ? styles.goalSelected : ""}`}
                    aria-pressed={isSelected}
                  >
                    <span className={styles.goalBox} aria-hidden="true" />
                    <span>{option}</span>
                  </button>
                );
              })}
            </div>
            {err && <p className={`${styles.fieldError} ${styles.goalsFieldError}`}>{err}</p>}
          </div>,
        );
        continue;
      }
      if (f.type === "textarea") {
        flush();
        blocks.push(
          <div key={f.key} className={`${styles.fieldWrap} ${styles.challengeField}`}>
            {label}
            <textarea
              id={id}
              name={f.key}
              rows={3}
              value={typeof answers[f.key] === "string" ? (answers[f.key] as string) : ""}
              onChange={(e) => setAnswer(f.key, e.target.value)}
              placeholder={f.placeholder}
              aria-invalid={Boolean(err)}
              aria-describedby={err ? `${id}-error` : undefined}
              className={`${styles.textareaInput} ${err ? styles.inputError : ""}`}
            />
            {err && <p id={`${id}-error`} className={styles.fieldError}>{err}</p>}
          </div>,
        );
        continue;
      }
      const common = {
        id,
        name: f.key,
        value: typeof answers[f.key] === "string" ? (answers[f.key] as string) : "",
        "aria-invalid": Boolean(err),
        "aria-describedby": err ? `${id}-error` : undefined,
        className: `${styles.textInput} ${err ? styles.inputError : ""}`,
      };
      stack.push(
        <div key={f.key} className={styles.fieldWrap}>
          {label}
          {f.type === "select" ? (
            <select {...common} onChange={(e) => setAnswer(f.key, e.target.value)}>
              <option value="">{f.placeholder || "Selecione"}</option>
              {(f.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          ) : (
            <input
              {...common}
              type={f.type}
              inputMode={f.type === "number" ? "numeric" : undefined}
              onChange={(e) => setAnswer(f.key, e.target.value)}
              placeholder={f.placeholder}
              autoComplete={AUTOCOMPLETE[f.key]}
            />
          )}
          {err && <p id={`${id}-error`} className={styles.fieldError}>{err}</p>}
        </div>,
      );
    }
    flush();
    return blocks;
  }

  const progressPercent = Math.round((step / totalSteps) * 100);
  const progressSegments = Array.from({ length: totalSteps }, (_, i) => i + 1);

  return (
    <div className={`${styles.splitLayout} ${fraunces.variable}`}>
      {/* ========================================================
          LADO ESQUERDO: Painel Editorial Institucional (no mobile, só o carrossel, abaixo do form)
          ======================================================== */}
      <aside className={styles.editorialPane}>
        <div className={styles.editorialContent}>
          <div className={styles.editorialTop}>
          <figure className={styles.teamPhoto}>
            <Image src="/time-kalidash.jpg" alt="Time da Kalidash reunido no escritório" fill priority quality={75} sizes="(max-width: 1023px) 1px, 46vw" />
          </figure>
          <div className={styles.brandRow}>
            <Link href="/" className={styles.editorialLogoLink} aria-label="Kalidash — Início">
              <BrandLogo tone="light" />
            </Link>
          </div>

          <div className={styles.editorialBody}>
            <span className={styles.eyebrow}>{t("eyebrow")}</span>
            <h1 className={styles.editorialTitle}>{t("title")}</h1>
            <p className={styles.editorialLead}>{t("lead")}</p>
          </div>
          </div>

          <div className={styles.editorialFooter}>
            <CasesCarousel />

            {config.whatsappUrl && (
              <a
                href={config.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.whatsappDirect}
              >
                <WhatsApp />
                <span>{t("whatsappDirect")}</span>
              </a>
            )}
          </div>
        </div>
      </aside>

      {/* ========================================================
          LADO DIREITO: Formulário Direto por Etapas (Foco Total)
          ======================================================== */}
      <main className={styles.formPane}>
        {/* Barra superior de navegação da etapa */}
        <header className={styles.stepHeader}>
          <div className={styles.headerLeft}>
            {/* Logo compacta visível apenas no mobile */}
            <Link href="/" className={styles.mobileLogo} aria-label="Kalidash — Início">
              <BrandLogo tone="dark" markOnly />
            </Link>
            <span className={styles.stepBadge}>
              Etapa {step} de {totalSteps}
            </span>
          </div>

          <button
            type="button"
            onClick={handleBackNav}
            className={styles.exitButton}
            aria-label="Voltar para a página anterior"
          >
            <ArrowLeft />
            <span>Voltar <span className={styles.exitSiteWord}>ao site</span></span>
          </button>
        </header>

        {/* Linha de progresso no topo */}
        <div
          className={styles.progressBarTrack}
          style={{ gridTemplateColumns: `repeat(${totalSteps}, 1fr)` }}
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          {progressSegments.map((n) => (
            <i
              key={n}
              className={`${styles.progressSeg} ${n <= step ? styles.progressSegOn : ""}`}
            />
          ))}
        </div>

        {/* Container do Formulário */}
        <div className={styles.formScrollArea}>
          <div className={styles.formContainer}>
            {status === "sent" ? (
              <div className={styles.successScreen}>
                <h2 className={styles.successHeading}>{t("successTitle")}</h2>
                <p className={styles.successBody}>{withBold(t("successText"))}</p>
                <div className={styles.successActions}>
                  <Link href="/" className={styles.successHomeButton}>
                    {t("successHome")}
                  </Link>
                  {config.whatsappUrl && (
                    <a
                      href={config.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.successWhatsAppButton}
                    >
                      <WhatsApp />
                      <span>{t("successWhatsapp")}</span>
                    </a>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={step === totalSteps ? handleSubmit : (e) => { e.preventDefault(); handleNext(); }} noValidate data-track-form="diagnostico">
                {/* Honeypot anti-spam */}
                <div aria-hidden="true" style={{ position: "absolute", left: "-9999px", width: 1, height: 1, overflow: "hidden" }}>
                  <label>
                    Não preencha este campo
                    <input name="kld_hp_url" value={website} onChange={(e) => setWebsite(e.target.value)} tabIndex={-1} autoComplete="new-password" />
                  </label>
                </div>

                {/* Etapa atual: textos e perguntas vêm do admin (Formulários > Diagnóstico) */}
                <div key={step} className={styles.stepBlock}>
                  <div>
                    {totalSteps > 1 && <span className={styles.stepSubtitle}>Passo {step} de {totalSteps}</span>}
                    {t(`step${step}Title`) && <h2 className={styles.stepHeading}>{t(`step${step}Title`)}</h2>}
                    {step === 1 && interest && (
                      <p className={styles.interestChip}>
                        Assunto: <strong>{INTERESTS[interest]}</strong>
                        <button type="button" onClick={() => setInterestDismissed(true)} aria-label="Remover assunto">×</button>
                      </p>
                    )}
                    {t(`step${step}Text`) && <p className={styles.stepDesc}>{t(`step${step}Text`)}</p>}
                  </div>
                  {renderFields(fieldsOf(step))}
                </div>

                {/* Feedback de envio / erro de API */}
                {status === "error" && (
                  <div className={styles.alertMessage} role="alert">
                    {t("error")}
                  </div>
                )}

                {/* ---------------- BOTÕES DE AÇÃO E NAVEGAÇÃO ---------------- */}
                <div className={`${styles.actionRow} ${step === 1 ? styles.actionRowEnd : ""}`}>
                  {step > 1 ? (
                    <button
                      type="button"
                      onClick={handlePrev}
                      className={styles.prevButton}
                      disabled={status === "sending"}
                    >
                      <ArrowLeft />
                      <span>{t("back")}</span>
                    </button>
                  ) : <div />}

                  {step < totalSteps ? (
                    <button
                      type="button"
                      onClick={handleNext}
                      className={styles.nextButton}
                    >
                      <span>{t("next")}</span>
                      <ArrowRight />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={status === "sending"}
                      className={styles.submitButton}
                    >
                      <span>{status === "sending" ? t("sending") : t("submit")}</span>
                      {status !== "sending" && <ArrowRight />}
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

/** "**texto**" vira negrito (o texto de sucesso, editado no admin); o resto sai como texto puro. */
function withBold(text: string) {
  return text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));
}
