// Arquivo de imagem no navegador: abrir, girar, reduzir e gravar de novo antes do envio. A API ainda confere tudo
// pelo conteúdo (apps/api/internal/blog/upload.go); aqui é o que evita o "passa de 8 MB" da foto de celular e o
// "formato não aceito" de quem tirou print em AVIF ou exportou do iPhone (Safari abre HEIC).
import { apiFetch } from '../api/http';
import { ACCEPTED_IMAGES, MAX_UPLOAD_BYTES, checkUploadFile } from './uploadCheck';
import { resolveAssetUrl } from './site';

/** Lado maior de uma foto que sobe sem edição. A API ainda limita a largura a 2000 px. */
export const MAX_UPLOAD_SIDE = 2400;
/** Lado maior do arquivo que sai do editor (o mesmo limite de largura da API: ela não precisa reduzir de novo). */
export const MAX_OUTPUT_SIDE = 2000;
/** Lado maior da cópia de trabalho do editor: folga para o zoom sem pesar a memória do celular. */
export const MAX_WORK_SIDE = 4096;
/** O seletor de arquivo: tudo que é imagem (o navegador converte o que souber abrir). */
export const IMAGE_ACCEPT = 'image/*,.heic,.heif,.avif';

export type Decoded = { source: CanvasImageSource; width: number; height: number; close: () => void };

const isHeic = (f: { name?: string; type: string }) => /hei[cf]/i.test(f.type) || /\.(heic|heif)$/i.test(f.name ?? '');

function unreadable(file: Blob & { name?: string }): Error {
  if (isHeic({ name: file.name, type: file.type })) {
    return new Error('Foto HEIC do iPhone: este navegador não abre. Exporte como JPEG (no iPhone: Ajustes › Câmera › Formatos › Mais compatível) ou suba pelo Safari.');
  }
  return new Error('Não consegui abrir esta imagem. Envie JPEG, PNG, WebP ou GIF (SVG não é aceito).');
}

/** Abre a imagem já virada como a câmera gravou (orientação EXIF). */
export async function decodeImage(blob: Blob): Promise<Decoded> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch { /* Safari antigo ou formato que só o <img> abre: tenta abaixo */ }
  }
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  try {
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw unreadable(blob as Blob & { name?: string });
  }
  return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
}

/** Algum pixel transparente? Só então vale guardar em PNG (JPEG perde a transparência). */
export function hasAlpha(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true;
  return false;
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob | null>((res) => canvas.toBlob(res, type, quality));

/**
 * Grava o canvas para subir: JPEG (vai bem em e-mail, inclusive no Outlook) ou PNG quando há transparência.
 * PNG grande demais cai para WebP, que guarda a transparência em bem menos bytes.
 */
export async function encodeCanvas(canvas: HTMLCanvasElement, mayHaveAlpha: boolean, baseName = 'imagem'): Promise<File> {
  const name = baseName.replace(/\.[a-z0-9]+$/i, '') || 'imagem';
  if (mayHaveAlpha && hasAlpha(canvas)) {
    const png = await toBlob(canvas, 'image/png');
    if (png && png.size <= MAX_UPLOAD_BYTES) return new File([png], `${name}.png`, { type: 'image/png' });
    const webp = await toBlob(canvas, 'image/webp', 0.9);
    if (webp && webp.type === 'image/webp' && webp.size <= MAX_UPLOAD_BYTES) return new File([webp], `${name}.webp`, { type: 'image/webp' });
  }
  const jpg = await toBlob(canvas, 'image/jpeg', 0.9);
  if (!jpg) throw new Error('O navegador não conseguiu gravar a imagem. Tente de novo.');
  return new File([jpg], `${name}.jpg`, { type: 'image/jpeg' });
}

/** Tipos que podem ter transparência (os outros sempre viram JPEG). */
export const mayHaveAlpha = (type: string) => /png|webp|gif|avif|bmp|tiff|x-icon/i.test(type);

/** Desenha `src` (já girado `quarterTurns` × 90°) num canvas com o lado maior limitado a `maxSide`. */
export function drawScaled(src: Decoded, maxSide: number, quarterTurns = 0): HTMLCanvasElement {
  const turns = ((quarterTurns % 4) + 4) % 4;
  const swap = turns % 2 === 1;
  const w0 = swap ? src.height : src.width;
  const h0 = swap ? src.width : src.height;
  const k = Math.min(1, maxSide / Math.max(w0, h0));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w0 * k));
  canvas.height = Math.max(1, Math.round(h0 * k));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('O navegador não conseguiu preparar a imagem.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((turns * Math.PI) / 2);
  const dw = src.width * k;
  const dh = src.height * k;
  ctx.drawImage(src.source, -dw / 2, -dh / 2, dw, dh);
  return canvas;
}

/**
 * O arquivo pronto para subir. Fica como veio quando já serve (formato aceito, até 8 MB e até 2400 px); senão o
 * navegador abre, reduz e grava de novo. GIF sobe como veio (pode ser animado).
 */
export async function prepareImageForUpload(file: File): Promise<File> {
  if (file.type === 'image/gif') {
    const problem = checkUploadFile(file);
    if (problem) throw new Error(problem);
    return file;
  }
  let decoded: Decoded;
  try {
    decoded = await decodeImage(file);
  } catch {
    throw unreadable(file);
  }
  try {
    const fits = ACCEPTED_IMAGES.includes(file.type) && file.size <= MAX_UPLOAD_BYTES
      && Math.max(decoded.width, decoded.height) <= MAX_UPLOAD_SIDE;
    if (fits) return file;
    return await encodeCanvas(drawScaled(decoded, MAX_UPLOAD_SIDE), mayHaveAlpha(file.type), file.name);
  } finally {
    decoded.close();
  }
}

/**
 * Os bytes de uma imagem que já está publicada, para editar. Primeiro direto (funciona quando o servidor da imagem
 * libera CORS, como o Unsplash); senão pela API, que busca do lado dela (o R2 e o Sanity não liberam CORS para o
 * admin, e o canvas recusaria a imagem).
 */
export async function fetchImageBlob(url: string): Promise<Blob> {
  const resolved = resolveAssetUrl(url);
  if (resolved.startsWith('blob:') || resolved.startsWith('data:')) return (await fetch(resolved)).blob();
  try {
    const res = await fetch(resolved, { mode: 'cors', credentials: 'omit', cache: 'no-store' });
    if (res.ok) {
      const blob = await res.blob();
      if (blob.type.startsWith('image/')) return blob;
    }
  } catch { /* sem CORS: tenta pela API */ }
  const res = await apiFetch('/api/blog/image-source', { method: 'POST', credentials: 'include', json: { url: resolved } });
  if (!res.ok) throw new Error((await res.text()).trim() || `Não consegui abrir a imagem (${res.status}).`);
  return res.blob();
}
