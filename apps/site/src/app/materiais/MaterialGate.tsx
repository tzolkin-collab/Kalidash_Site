"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MaterialContent, MaterialHead } from "./MaterialView";
import { MATERIAL_ACCESS_HASH, materialAccessKey, type MaterialSettings, type PublicMaterial } from "@/lib/materials";
import { DEFAULT_FORMS, fieldOf, type SiteForm } from "@/lib/siteForms";
import styles from "./materiais.module.css";

// O código liberado fica salvo no navegador, por material, para a pessoa não digitar de novo ao voltar.
export const codeKey = (slug: string) => `kalidash-material:${slug}`;

// Libera pelo código ou pelo comprovante do banner do blog (token): o banner já coletou nome e e-mail.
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

// Comprovante do banner do blog: o salvo no navegador ou o do fragmento do link (#acesso=...), que sai da barra de
// endereço assim que é lido.
function accessToken(slug: string): string {
  const hash = new URLSearchParams(window.location.hash.slice(1)).get(MATERIAL_ACCESS_HASH) || "";
  if (hash) {
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    return hash;
  }
  try { return localStorage.getItem(materialAccessKey(slug)) || ""; } catch { return ""; }
}

// Página de um material por código. Ela não tem tela de código própria: quem veio do banner do blog entra com o
// comprovante do cadastro; sem ele, vale o código salvo; sem nenhum dos dois (ou com um que não vale mais), manda
// para a tela de código em /materiais. Liberado, mostra o material inteiro.
export function LockedMaterial({ slug }: { slug: string }) {
  const router = useRouter();
  const [material, setMaterial] = useState<PublicMaterial | null>(null);

  useEffect(() => {
    let live = true;
    const toCodeScreen = () => router.replace(`/materiais?material=${encodeURIComponent(slug)}`);
    const byCode = () => {
      let saved = "";
      try { saved = localStorage.getItem(codeKey(slug)) || ""; } catch {}
      if (!saved) { toCodeScreen(); return; }
      unlockMaterial({ code: saved, slug })
        .then((m) => { if (live) setMaterial(m); })
        .catch(() => {
          try { localStorage.removeItem(codeKey(slug)); } catch {}
          toCodeScreen();
        });
    };
    const token = accessToken(slug);
    if (!token) { byCode(); return () => { live = false; }; }
    unlockMaterial({ token, slug })
      .then((m) => {
        if (!live) return;
        try { localStorage.setItem(materialAccessKey(slug), token); } catch {}
        setMaterial(m);
      })
      .catch(() => {
        try { localStorage.removeItem(materialAccessKey(slug)); } catch {}
        byCode();
      });
    return () => { live = false; };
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
