"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { isUntracked } from "@/lib/untracked";
import styles from "./privacy-notice.module.css";

/* Aviso de privacidade (LGPD). Decisão do dono em 30/11: consentimento ao continuar navegando. As ferramentas de
 * medição (GA4, Meta Pixel, Clarity, GTM) carregam desde a primeira página, como antes; o aviso informa e leva à
 * política. "Entendi" só esconde o aviso neste navegador (localStorage). Sem acesso ao localStorage (aba anônima,
 * dados bloqueados) o aviso volta a cada página, o que é o lado seguro. */
const KEY = "kld_privacy_notice";

export default function PrivacyNotice() {
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let seen = false;
    try {
      seen = window.localStorage.getItem(KEY) === "1";
    } catch {
      /* sem armazenamento: mostra */
    }
    // Decide depois de montar: o HTML do servidor não sabe o que o navegador guardou (sem erro de hidratação).
    const id = requestAnimationFrame(() => setOpen(!seen));
    return () => cancelAnimationFrame(id);
  }, []);

  if (!open || isUntracked(pathname)) return null;

  const dismiss = () => {
    try {
      window.localStorage.setItem(KEY, "1");
    } catch {
      /* sem armazenamento: some só nesta página */
    }
    setOpen(false);
  };

  return (
    <aside className={styles.notice} role="region" aria-label="Aviso de privacidade">
      {/* No celular sai a versão curta, numa linha com o botão: a longa ocupava um terço da tela e cobria formulários. */}
      <p className={styles.text}>
        <span className={styles.long}>
          Usamos cookies e ferramentas de medição (Google Analytics, Meta e Microsoft Clarity) para entender como o site
          é usado e melhorar os conteúdos. Ao continuar navegando, você concorda com isso e com a nossa{" "}
        </span>
        <span className={styles.short}>Usamos cookies para medir o uso do site. Ao continuar, você concorda com a </span>
        <Link href="/privacidade#cookies" className={styles.link}>
          Política de Privacidade
        </Link>
        .
      </p>
      <button type="button" className={styles.button} onClick={dismiss}>
        Entendi
      </button>
    </aside>
  );
}
