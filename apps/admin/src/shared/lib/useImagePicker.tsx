import { useRef } from 'react';
import { IMAGE_ACCEPT } from './imageFile';

/** Seletor de foto escondido: `open()` abre a janela de arquivos, `input` vai em qualquer lugar do JSX. */
export function useImagePicker(onFile: (file: File) => void) {
  const ref = useRef<HTMLInputElement>(null);
  const input = (
    <input ref={ref} type="file" accept={IMAGE_ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
  );
  return { open: () => ref.current?.click(), input };
}
