"use client";

import { useEffect, useState } from "react";
import { MaterialContent } from "./MaterialView";
import { DEFAULT_BUTTON, DEFAULT_GATE_TEXT, DEFAULT_GATE_TITLE, type PublicMaterial } from "@/lib/materials";
import styles from "./materiais.module.css";

export const codeKey = (slug: string) => `kalidash-material:${slug}`;

export async function unlockMaterial(code: string, slug?: string): Promise<PublicMaterial> {
  const res = await fetch("/api/materiais/unlock", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, slug }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Não consegui liberar agora. Tente de novo.");
  return data as PublicMaterial;
}

// Material por código: pede o código e, liberado, mostra o conteúdo. O código fica salvo no navegador para a
// pessoa não precisar digitar de novo ao voltar.
export function MaterialGate({ material }: { material: PublicMaterial }) {
  const [unlocked, setUnlocked] = useState<PublicMaterial | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let saved = "";
    try { saved = localStorage.getItem(codeKey(material.slug)) || ""; } catch {}
    if (!saved) { setChecking(false); return; }
    unlockMaterial(saved, material.slug)
      .then(setUnlocked)
      .catch(() => { try { localStorage.removeItem(codeKey(material.slug)); } catch {} })
      .finally(() => setChecking(false));
  }, [material.slug]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const m = await unlockMaterial(code, material.slug);
      try { localStorage.setItem(codeKey(material.slug), code.trim()); } catch {}
      setUnlocked(m);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (unlocked) return <MaterialContent material={unlocked} html={unlocked.body ?? ""} />;
  if (checking) return <div className={styles.gate} aria-busy="true"><p className={styles.gateText}>Carregando…</p></div>;

  return (
    <CodeForm
      title={material.gateTitle || DEFAULT_GATE_TITLE}
      text={material.gateText || DEFAULT_GATE_TEXT}
      button={material.buttonLabel || DEFAULT_BUTTON}
      code={code}
      setCode={setCode}
      error={error}
      busy={busy}
      onSubmit={submit}
    />
  );
}

export function CodeForm(props: {
  title: string; text: string; button: string; code: string; setCode: (v: string) => void;
  error: string; busy: boolean; onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <form className={styles.gate} onSubmit={props.onSubmit}>
      <h2 className={styles.gateTitle}>{props.title}</h2>
      <p className={styles.gateText}>{props.text}</p>
      <div className={styles.gateRow}>
        <label className={styles.srOnly} htmlFor="material-code">Código</label>
        <input
          id="material-code"
          className={styles.gateInput}
          value={props.code}
          onChange={(e) => props.setCode(e.target.value)}
          placeholder="Seu código"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={60}
          aria-invalid={props.error ? true : undefined}
          aria-describedby={props.error ? "material-code-error" : undefined}
        />
        <button className={styles.gateButton} type="submit" disabled={props.busy || !props.code.trim()}>
          {props.busy ? "Conferindo…" : props.button}
        </button>
      </div>
      {props.error && <p id="material-code-error" className={styles.gateError} role="alert">{props.error}</p>}
    </form>
  );
}
