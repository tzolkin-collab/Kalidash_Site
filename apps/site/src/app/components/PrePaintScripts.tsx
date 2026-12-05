"use client";

import { useRef } from "react";
import { useServerInsertedHTML } from "next/navigation";

/* Scripts que precisam rodar antes da primeira pintura (cabeçalho recolhido, abertura com o logo).
 * Entram só no HTML que o servidor manda. Como <script> dentro do layout, o React reclamava no console
 * ("Encountered a script tag while rendering React component") toda vez que o layout era montado no navegador,
 * o que acontece nas páginas 404. */
export default function PrePaintScripts({ scripts }: { scripts: string[] }) {
  const sent = useRef(false);
  useServerInsertedHTML(() => {
    if (sent.current) return null;
    sent.current = true;
    return (
      <>
        {scripts.map((code, i) => (
          <script key={i} dangerouslySetInnerHTML={{ __html: code }} />
        ))}
      </>
    );
  });
  return null;
}
