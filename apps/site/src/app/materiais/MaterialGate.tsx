"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MaterialContent, MaterialHead } from "./MaterialView";
import type { MaterialSettings, PublicMaterial } from "@/lib/materials";
import styles from "./materiais.module.css";

// O código liberado fica salvo no navegador, por material, para a pessoa não digitar de novo ao voltar.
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

// Página de um material por código. Ela não tem tela de código própria: sem código salvo (ou com um que não vale
// mais), manda para a tela de código em /materiais. Com o código certo, mostra o material inteiro.
export function LockedMaterial({ slug }: { slug: string }) {
  const router = useRouter();
  const [material, setMaterial] = useState<PublicMaterial | null>(null);

  useEffect(() => {
    let saved = "";
    try { saved = localStorage.getItem(codeKey(slug)) || ""; } catch {}
    const toCodeScreen = () => router.replace(`/materiais?material=${encodeURIComponent(slug)}`);
    if (!saved) { toCodeScreen(); return; }
    unlockMaterial(saved, slug)
      .then(setMaterial)
      .catch(() => {
        try { localStorage.removeItem(codeKey(slug)); } catch {}
        toCodeScreen();
      });
  }, [slug, router]);

  if (!material) return <div className={styles.loading} aria-busy="true">Abrindo o material…</div>;
  return (
    <>
      <MaterialHead material={material} />
      <MaterialContent material={material} html={material.body ?? ""} />
    </>
  );
}

// Tela de código (/materiais): o código sozinho já leva ao material dono dele.
export function CodeScreen({ settings, wanted }: { settings: MaterialSettings; wanted?: string }) {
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
      const m = await unlockMaterial(code);
      try { localStorage.setItem(codeKey(m.slug), code.trim()); } catch {}
      router.push(`/materiais/${encodeURIComponent(m.slug)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <form className={styles.codeCard} onSubmit={submit}>
      <p className={styles.codeEyebrow}>{wanted ? "Material com código" : "Materiais Kalidash"}</p>
      <h1 className={styles.codeTitle}>{settings.gateTitle}</h1>
      <p className={styles.codeText}>{settings.gateText}</p>
      <label className={styles.srOnly} htmlFor="material-code">Código</label>
      <input
        id="material-code"
        className={styles.codeInput}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="Seu código"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        autoFocus
        maxLength={60}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "material-code-error" : undefined}
      />
      <button className={styles.codeButton} type="submit" disabled={busy || !code.trim()}>
        {busy ? "Conferindo…" : settings.buttonLabel}
      </button>
      {error && <p id="material-code-error" className={styles.codeError} role="alert">{error}</p>}
    </form>
  );
}
