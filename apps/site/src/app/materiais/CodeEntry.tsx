"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CodeForm, codeKey, unlockMaterial } from "./MaterialGate";

// Tela geral /materiais: o código sozinho já leva ao material dono dele.
export default function CodeEntry() {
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
    <CodeForm
      title="Digite o código do seu material"
      text="Coloque o código que você recebeu no vídeo, no post ou na aula para abrir o material."
      button="Acessar material"
      code={code}
      setCode={setCode}
      error={error}
      busy={busy}
      onSubmit={submit}
    />
  );
}
