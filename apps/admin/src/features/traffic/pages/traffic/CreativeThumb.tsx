import { MediaThumb } from '../../../../shared/components/MediaThumb';
import { formatLabel } from '../../lib/creatives';
import type { Creative } from '../../lib/creatives';

/** Foto da peça orgânica (lista de criativos e cards do Geral); sem foto, o formato; `null` = links sem peça. */
export function CreativeThumb({ creative, className }: { creative: Pick<Creative, 'mediaUrl' | 'format'> | null; className: string }) {
  return (
    <MediaThumb
      className={className}
      format={creative?.format}
      src={creative?.mediaUrl}
      fallback={<span>{creative ? `${formatLabel(creative.format)} sem imagem` : 'Links sem peça'}</span>}
    />
  );
}
