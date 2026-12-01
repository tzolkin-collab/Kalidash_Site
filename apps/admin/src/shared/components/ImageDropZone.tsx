import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ImagePlus } from 'lucide-react';
import { useImagePicker } from '../lib/useImagePicker';
import './imageEditor.css';

const firstImage = (files: FileList | null | undefined) =>
  [...(files ?? [])].find((f) => f.type.startsWith('image/') || /\.(heic|heif|avif)$/i.test(f.name));

type Props = {
  label: string;
  hint?: string;
  onFile: (file: File) => void;
  /** Liga o "usar o endereço de uma imagem" (e colar um link com a área em foco). */
  onUrl?: (url: string) => void;
  compact?: boolean;
  icon?: ReactNode;
};

/**
 * Onde a foto entra: clicar abre o seletor, arrastar um arquivo solta aqui e Ctrl+V cola um print ou link.
 * Os eventos são nativos e param aqui: dentro de um bloco do BlockNote, o editor de texto pegaria o arquivo
 * solto antes do React e criaria um bloco de imagem no lugar.
 */
export function ImageDropZone({ label, hint, onFile, onUrl, compact, icon }: Props) {
  const zone = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);
  const [urlOpen, setUrlOpen] = useState(false);
  const [url, setUrl] = useState('');
  const picker = useImagePicker(onFile);
  const latest = useRef({ onFile, onUrl });
  useLayoutEffect(() => { latest.current = { onFile, onUrl }; });

  useEffect(() => {
    const el = zone.current;
    if (!el) return;
    const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      setOver(true);
    };
    const onDragLeave = (e: DragEvent) => {
      if (!el.contains(e.relatedTarget as Node | null)) setOver(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      setOver(false);
      const f = firstImage(e.dataTransfer?.files);
      if (f) latest.current.onFile(f);
    };
    const onPaste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return; // colar no campo de endereço é do campo
      const f = firstImage(e.clipboardData?.files);
      if (f) {
        e.preventDefault();
        e.stopPropagation();
        latest.current.onFile(f);
        return;
      }
      const text = e.clipboardData?.getData('text')?.trim() ?? '';
      if (latest.current.onUrl && /^https?:\/\/\S+$/i.test(text)) {
        e.preventDefault();
        e.stopPropagation();
        latest.current.onUrl(text);
      }
    };
    el.addEventListener('dragover', onDragOver);
    el.addEventListener('dragleave', onDragLeave);
    el.addEventListener('drop', onDrop);
    el.addEventListener('paste', onPaste);
    return () => {
      el.removeEventListener('dragover', onDragOver);
      el.removeEventListener('dragleave', onDragLeave);
      el.removeEventListener('drop', onDrop);
      el.removeEventListener('paste', onPaste);
    };
  }, []);

  const submitUrl = () => {
    const u = url.trim();
    if (/^https?:\/\//i.test(u) || u.startsWith('/')) onUrl?.(u);
  };

  return (
    <div ref={zone} className={`img-drop${over ? ' is-over' : ''}${compact ? ' is-compact' : ''}`}>
      <button type="button" className="img-drop-target" onClick={picker.open}>
        {icon ?? <ImagePlus size={compact ? 18 : 22} />}
        <strong>{label}</strong>
        <span>{hint ?? 'Arraste a foto para cá, cole com Ctrl+V ou clique para escolher. Fotos grandes são reduzidas sozinhas.'}</span>
      </button>
      {picker.input}
      {onUrl && (urlOpen ? (
        <div className="img-drop-url">
          <input
            className="input" type="url" value={url} autoFocus placeholder="https://… endereço da imagem"
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); submitUrl(); } if (e.key === 'Escape') setUrlOpen(false); }}
          />
          <button type="button" className="btn btn-sm" disabled={!url.trim()} onClick={submitUrl}>Abrir</button>
        </div>
      ) : (
        <button type="button" className="img-drop-link" onClick={() => setUrlOpen(true)}>ou usar o endereço de uma imagem</button>
      ))}
    </div>
  );
}
