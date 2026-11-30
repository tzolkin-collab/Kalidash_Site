import { useState } from 'react';
import type { ReactNode } from 'react';

type Props = {
  src?: string | null;
  /** O que aparece sem imagem ou quando ela falha (texto, ícone ou logo). null = não mostra nada. */
  fallback: ReactNode;
  /** A caixa (tamanho, proporção, borda) é do CSS de quem usa: tr-media, tr-thumb, og-card-media, ig-avatar… */
  className: string;
  title?: string;
  /** Proporção por formato (reels, carrossel…), lida pelo CSS. */
  format?: string;
  /** false para a imagem que já está na tela ao abrir (capa do painel, avatar). */
  lazy?: boolean;
};

/**
 * Miniatura de mídia de fora (Meta, Instagram, upload da equipe). Sempre sem referrer (o CDN da Meta recusa imagem
 * pedida com referrer de outro site) e, se a imagem não vem ou falha, mostra o `fallback` no lugar. Antes eram quatro
 * versões: duas com estado, duas que escondiam a imagem mexendo no DOM e uma sem tratar falha (imagem quebrada).
 */
export function MediaThumb({ src, fallback, className, title, format, lazy = true }: Props) {
  const [failed, setFailed] = useState<string | null>(null);
  const show = !!src && failed !== src;
  if (!show && fallback === null) return null;
  return (
    <span className={className} title={title} data-format={format}>
      {show ? <img src={src} alt="" loading={lazy ? 'lazy' : undefined} referrerPolicy="no-referrer" onError={() => setFailed(src)} /> : fallback}
    </span>
  );
}
