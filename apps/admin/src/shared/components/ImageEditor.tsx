import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ImagePlus, LoaderCircle, RotateCcw, RotateCw, Undo2, X, ZoomIn, ZoomOut } from 'lucide-react';
import {
  MAX_ZOOM, MIN_ZOOM, aspectOf, cropRect, fitFrame, objectPositionOf, outputSize, panView, viewFromObjectPosition, zoomView,
} from '../lib/imageMath';
import type { Size, View } from '../lib/imageMath';
import {
  IMAGE_ACCEPT, MAX_OUTPUT_SIDE, MAX_UPLOAD_SIDE, MAX_WORK_SIDE, decodeImage, drawScaled, encodeCanvas, fetchImageBlob,
  mayHaveAlpha, prepareImageForUpload,
} from '../lib/imageFile';
import type { Decoded } from '../lib/imageFile';
import type { CropGuide, CropPreset } from '../lib/imagePresets';
import { uploadPreparedImage } from '../../features/blog/lib/blog';
import './imageEditor.css';

/* Editor de imagem do admin: abre a foto (arquivo novo ou já publicada), deixa enquadrar com arrastar, zoom
 * (roda do mouse, pinça, botões, teclado) e girar, e sobe o recorte pronto. Substitui o PhotoCropModal, que abria
 * a foto em tamanho natural (o "Aplicar" sem mexer cortava só o miolo), deixava arrastar a foto para fora do quadro
 * e, com imagem do R2/Sanity (sem CORS), falhava calado e só mexia no enquadramento. A conta é de imageMath.ts. */

export type ImageEditorResult = { url: string; focusY: number };

type Props = {
  /** Arquivo escolhido agora ou endereço de uma imagem (publicada ou colada). */
  source: File | string;
  /** 'new': foto que ainda não está no site (arquivo ou endereço colado) — sempre sobe para o nosso storage.
   *  'edit': foto já em uso — sem mudança nenhuma, devolve o mesmo endereço. Padrão: arquivo = new, endereço = edit. */
  mode?: 'new' | 'edit';
  title: string;
  presets: CropPreset[];
  guides?: CropGuide[];
  /** Nome do que o quadro inteiro representa (ex.: "Lista do blog e e-mail"). */
  frameLabel?: string;
  /** object-position vertical da foto hoje (0..100): o editor abre mostrando o mesmo recorte. */
  initialFocusY?: number;
  /** Largura mínima recomendada do arquivo final; abaixo dela aparece o aviso de foto borrada. */
  minWidth?: number;
  onClose: () => void;
  onDone: (result: ImageEditorResult) => void;
  /** Endereço colado que não abriu para edição: oferecer usar como está. */
  onUseUrlAsIs?: (url: string) => void;
};

type Loaded = { blob: Blob; name: string; decoded: Decoded };
type Work = { source: CanvasImageSource; size: Size };

const ZOOM_STEP = 1.25;
const PAN_STEP = 24;
const zoomToSlider = (z: number) => Math.round((Math.log(z) / Math.log(MAX_ZOOM)) * 1000);
const sliderToZoom = (v: number) => Math.pow(MAX_ZOOM, v / 1000);
const nameOf = (s: File | string) => (typeof s === 'string' ? s.split('/').pop()?.split('?')[0] || 'imagem' : s.name);
/** A tecla é do controle com foco (campo, slider; Enter/espaço num botão), não do editor. */
const isTyping = (t: EventTarget | null, key: string) => t instanceof HTMLElement
  && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable || (t.tagName === 'BUTTON' && (key === 'Enter' || key === ' ')));

export function ImageEditor({
  source, mode: modeProp, title, presets, guides = [], frameLabel, initialFocusY, minWidth,
  onClose, onDone, onUseUrlAsIs,
}: Props) {
  const [src, setSrc] = useState<File | string>(source);
  const mode = src !== source ? 'new' : (modeProp ?? (typeof source === 'string' ? 'edit' : 'new'));
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [turns, setTurns] = useState(0);
  const [presetIdx, setPresetIdx] = useState(0);
  const [view, setView] = useState<View>({ zoom: 1, cx: 0.5, cy: 0.5 });
  const [stage, setStage] = useState<Size>({ w: 0, h: 0 });
  const [busy, setBusy] = useState<null | 'preparing' | 'uploading'>(null);
  const [error, setError] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // 1. Abre a foto: arquivo direto; endereço pelo navegador (CORS) ou pela API.
  useEffect(() => {
    let alive = true;
    let decoded: Decoded | null = null;
    setLoaded(null);
    setLoadError(null);
    setError(null);
    (async () => {
      try {
        const blob = typeof src === 'string' ? await fetchImageBlob(src) : src;
        decoded = await decodeImage(blob);
        if (!alive) return decoded.close();
        setLoaded({ blob, name: nameOf(src), decoded });
      } catch (e) {
        if (alive) setLoadError(e instanceof Error ? e.message : 'Não consegui abrir esta imagem.');
      }
    })();
    return () => { alive = false; decoded?.close(); };
  }, [src]);

  // 2. Cópia de trabalho: a foto girada e limitada a 4096 px (a original quando já serve).
  const work = useMemo<Work | null>(() => {
    if (!loaded) return null;
    const d = loaded.decoded;
    if (turns % 4 === 0 && Math.max(d.width, d.height) <= MAX_WORK_SIDE) return { source: d.source, size: { w: d.width, h: d.height } };
    const canvas = drawScaled(d, MAX_WORK_SIDE, turns);
    return { source: canvas, size: { w: canvas.width, h: canvas.height } };
  }, [loaded, turns]);

  const preset = presets[Math.min(presetIdx, presets.length - 1)];
  const aspect = work ? aspectOf(preset.value, work.size) : 16 / 9;

  // Toda troca de foto, giro ou proporção recomeça do enquadramento inteiro (ou do que o site mostra hoje).
  const firstOpen = useRef(true);
  useEffect(() => {
    if (!work) return;
    const useFocus = firstOpen.current && initialFocusY !== undefined && mode === 'edit';
    firstOpen.current = false;
    setView(useFocus ? viewFromObjectPosition(work.size, aspect, initialFocusY) : { zoom: 1, cx: 0.5, cy: 0.5 });
  }, [work, aspect]); // eslint-disable-line react-hooks/exhaustive-deps

  // Palco: mede para o quadro caber com folga.
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setStage({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pad = stage.w < 520 ? 14 : 36;
  const frame = fitFrame(stage, aspect, pad);
  const frameX = (stage.w - frame.w) / 2;
  const frameY = (stage.h - frame.h) / 2;
  const crop = work ? cropRect(work.size, aspect, view) : { x: 0, y: 0, w: 1, h: 1 };
  const scale = frame.w / crop.w;
  const out = outputSize(crop, MAX_OUTPUT_SIDE);
  const whole = !!work && turns % 4 === 0 && crop.w >= work.size.w - 0.5 && crop.h >= work.size.h - 0.5;

  // Geometria atual para os eventos (que não re-renderizam a cada movimento).
  const geo = useRef({ work, aspect, scale, frameX, frameY, frame });
  useLayoutEffect(() => { geo.current = { work, aspect, scale, frameX, frameY, frame }; });

  // 3. Desenha a foto inteira no palco (o que sai do quadro fica escurecido pela máscara do CSS).
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !work || !stage.w) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(stage.w * dpr)) canvas.width = Math.round(stage.w * dpr);
    if (canvas.height !== Math.round(stage.h * dpr)) canvas.height = Math.round(stage.h * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const k = scale * dpr;
    ctx.setTransform(k, 0, 0, k, (frameX - crop.x * scale) * dpr, (frameY - crop.y * scale) * dpr);
    ctx.drawImage(work.source, 0, 0, work.size.w, work.size.h);
  }, [work, stage, scale, frameX, frameY, crop.x, crop.y]);

  const zoomAt = useCallback((factor: number, clientX?: number, clientY?: number) => {
    const g = geo.current;
    if (!g.work) return;
    const rect = stageRef.current?.getBoundingClientRect();
    const ax = rect && clientX !== undefined ? (clientX - rect.left - g.frameX) / g.frame.w : 0.5;
    const ay = rect && clientY !== undefined ? (clientY - rect.top - g.frameY) / g.frame.h : 0.5;
    setView((v) => zoomView(g.work!.size, g.aspect, v, v.zoom * factor, ax, ay));
  }, []);

  const pan = useCallback((dx: number, dy: number) => {
    const g = geo.current;
    if (!g.work) return;
    setView((v) => panView(g.work!.size, g.aspect, v, dx, dy, g.scale));
  }, []);

  // Roda do mouse e pinça do trackpad (chega como wheel com ctrl): zoom no ponto do cursor.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (busy) return;
      const speed = e.ctrlKey ? 0.012 : 0.0018;
      zoomAt(Math.exp(-e.deltaY * speed), e.clientX, e.clientY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt, busy]);

  // Arrastar com um dedo/mouse; pinça com dois dedos.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const onPointerDown = (e: React.PointerEvent) => {
    if (!work || busy || e.button > 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pinch.current = null;
    setDragging(true);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    if (pts.length === 1) {
      pan(e.clientX - prev.x, e.clientY - prev.y);
    } else if (pts.length === 2) {
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinch.current) zoomAt(dist / pinch.current, (pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
      pinch.current = dist;
    }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    pinch.current = null;
    if (pointers.current.size === 0) setDragging(false);
  };

  const reset = () => setView({ zoom: 1, cx: 0.5, cy: 0.5 });
  const rotate = (d: 1 | -1) => setTurns((t) => (t + d + 4) % 4);

  const replaceWith = (file: File | undefined) => {
    if (!file || busy) return;
    setTurns(0);
    firstOpen.current = false;
    setSrc(file);
  };

  // 4. Sobe: o recorte (ou a foto inteira) já em JPEG/PNG do tamanho certo.
  const apply = async (useWhole: boolean) => {
    if (!work || !loaded || busy) return;
    setError(null);
    setBusy('preparing');
    try {
      const fullView = cropRect(work.size, aspect, { ...view, zoom: 1 });
      // Foto inteira: o quadro vira só o ponto de foco vertical (o site recorta com object-position).
      const focusY = useWhole ? objectPositionOf(work.size, fullView) : 50;
      const untouched = turns % 4 === 0 && (useWhole || whole);
      if (untouched && mode === 'edit' && typeof src === 'string') {
        onDone({ url: src, focusY });
        return;
      }
      let file: File;
      if (untouched) {
        const original = loaded.blob instanceof File ? loaded.blob : new File([loaded.blob], loaded.name, { type: loaded.blob.type });
        file = await prepareImageForUpload(original);
      } else if (useWhole) {
        file = await encodeCanvas(drawScaled(loaded.decoded, MAX_UPLOAD_SIDE, turns), mayHaveAlpha(loaded.blob.type), loaded.name);
      } else {
        const canvas = document.createElement('canvas');
        canvas.width = out.w;
        canvas.height = out.h;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('O navegador não conseguiu preparar o recorte.');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(work.source, crop.x, crop.y, crop.w, crop.h, 0, 0, out.w, out.h);
        file = await encodeCanvas(canvas, mayHaveAlpha(loaded.blob.type), loaded.name);
      }
      setBusy('uploading');
      onDone({ url: await uploadPreparedImage(file), focusY });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não consegui subir a imagem. Tente de novo.');
    } finally {
      setBusy(null);
    }
  };

  // Teclado: setas movem, +/- zoom, 0 recomeça, Enter aplica, Esc fecha.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (!busy) onClose();
      return;
    }
    if (!work || busy || isTyping(e.target, e.key)) return;
    const step = e.shiftKey ? PAN_STEP * 4 : PAN_STEP;
    const keys: Record<string, () => void> = {
      ArrowLeft: () => pan(step, 0), ArrowRight: () => pan(-step, 0), ArrowUp: () => pan(0, step), ArrowDown: () => pan(0, -step),
      '+': () => zoomAt(ZOOM_STEP), '=': () => zoomAt(ZOOM_STEP), '-': () => zoomAt(1 / ZOOM_STEP), '0': reset,
      Enter: () => void apply(false),
    };
    const run = keys[e.key];
    if (run) { e.preventDefault(); run(); }
  };

  // Foco no diálogo ao abrir e de volta onde estava ao fechar.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    dialogRef.current?.focus();
    return () => before?.focus?.();
  }, []);

  const lowRes = !!minWidth && !!work && out.w < minWidth;
  const ready = !!work && stage.w > 0;
  const status = busy === 'preparing' ? 'Preparando a imagem…' : busy === 'uploading' ? 'Enviando…' : null;
  const titleId = 'img-editor-title';

  return createPortal(
    <div
      className="popup-overlay img-editor-overlay"
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDropping(true); } }}
      onDragLeave={(e) => { if (!e.relatedTarget || e.target === e.currentTarget) setDropping(false); }}
      onDrop={(e) => { e.preventDefault(); setDropping(false); replaceWith(e.dataTransfer.files[0]); }}
    >
      <div ref={dialogRef} className="img-editor" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} onKeyDown={onKeyDown}>
        <header className="img-editor-head">
          <div>
            <h2 id={titleId}>{title}</h2>
            <p>Arraste para enquadrar · role ou pince para o zoom{guides.length > 0 ? ' · o tracejado mostra o que cada tela corta' : ''}</p>
          </div>
          <button type="button" className="popup-close" onClick={onClose} disabled={!!busy} aria-label="Fechar"><X size={18} /></button>
        </header>

        <div
          ref={stageRef}
          className={`img-editor-stage${dragging ? ' is-dragging' : ''}${dropping ? ' is-dropping' : ''}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onDoubleClick={(e) => zoomAt(e.shiftKey ? 1 / 2 : 2, e.clientX, e.clientY)}
        >
          <canvas ref={canvasRef} className="img-editor-canvas" style={{ width: stage.w, height: stage.h }} aria-hidden="true" />
          {ready && (
            <div className="img-editor-frame" style={{ left: frameX, top: frameY, width: frame.w, height: frame.h }}>
              <span className="img-editor-thirds" />
              {frameLabel && <span className="img-editor-tag is-frame">{frameLabel}</span>}
              {guides.map((g) => {
                const wider = g.aspect >= aspect;
                const w = wider ? frame.w : frame.h * g.aspect;
                const h = wider ? frame.w / g.aspect : frame.h;
                return (
                  <span key={g.label} className="img-editor-guide" style={{ width: w, height: h, left: (frame.w - w) / 2, top: (frame.h - h) / 2 }}>
                    <span className="img-editor-tag">{g.label}</span>
                  </span>
                );
              })}
            </div>
          )}
          {!work && !loadError && (
            <div className="img-editor-status"><LoaderCircle size={18} className="img-editor-spin" /> Abrindo a foto…</div>
          )}
          {loadError && (
            <div className="img-editor-status is-error">
              <p>{loadError}</p>
              <div>
                <button type="button" className="btn btn-sm" onClick={() => fileRef.current?.click()}><ImagePlus size={13} /> Escolher um arquivo</button>
                {onUseUrlAsIs && typeof src === 'string' && (
                  <button type="button" className="btn btn-sm" onClick={() => onUseUrlAsIs(src)}>Usar o endereço sem editar</button>
                )}
              </div>
            </div>
          )}
          {status && <div className="img-editor-status is-busy"><LoaderCircle size={18} className="img-editor-spin" /> {status}</div>}
          {dropping && <div className="img-editor-status is-drop">Solte para trocar a foto</div>}
        </div>

        <div className="img-editor-tools">
          {presets.length > 1 && (
            <div className="img-editor-chips" role="radiogroup" aria-label="Proporção">
              {presets.map((p, i) => (
                <button key={p.value} type="button" role="radio" aria-checked={i === presetIdx} className={i === presetIdx ? 'is-on' : ''} disabled={!!busy} onClick={() => setPresetIdx(i)}>
                  {p.label}
                </button>
              ))}
            </div>
          )}
          <div className="img-editor-zoom">
            <button type="button" className="img-editor-icon" onClick={() => zoomAt(1 / ZOOM_STEP)} disabled={!work || !!busy || view.zoom <= MIN_ZOOM} aria-label="Diminuir zoom" title="Diminuir zoom (−)"><ZoomOut size={15} /></button>
            <input
              type="range" min={0} max={1000} step={1} value={zoomToSlider(view.zoom)} disabled={!work || !!busy} aria-label="Zoom"
              onChange={(e) => { const z = sliderToZoom(Number(e.target.value)); setView((v) => (work ? zoomView(work.size, aspect, v, z) : v)); }}
            />
            <button type="button" className="img-editor-icon" onClick={() => zoomAt(ZOOM_STEP)} disabled={!work || !!busy || view.zoom >= MAX_ZOOM} aria-label="Aumentar zoom" title="Aumentar zoom (+)"><ZoomIn size={15} /></button>
            <span className="img-editor-pct">{Math.round(view.zoom * 100)}%</span>
          </div>
          <div className="img-editor-more">
            <button type="button" className="img-editor-icon" onClick={() => rotate(-1)} disabled={!work || !!busy} aria-label="Girar para a esquerda" title="Girar para a esquerda"><RotateCcw size={15} /></button>
            <button type="button" className="img-editor-icon" onClick={() => rotate(1)} disabled={!work || !!busy} aria-label="Girar para a direita" title="Girar para a direita"><RotateCw size={15} /></button>
            <button type="button" className="img-editor-icon" onClick={reset} disabled={!work || !!busy} aria-label="Recomeçar o enquadramento" title="Recomeçar (0)"><Undo2 size={15} /></button>
            <button type="button" className="btn btn-sm" onClick={() => fileRef.current?.click()} disabled={!!busy}><ImagePlus size={13} /> Outra foto</button>
            <input ref={fileRef} type="file" accept={IMAGE_ACCEPT} hidden onChange={(e) => { replaceWith(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
        </div>

        <footer className="img-editor-foot">
          <span className={`img-editor-info${error ? ' is-error' : lowRes ? ' is-warn' : ''}`} role={error ? 'alert' : undefined}>
            {error
              ?? (lowRes ? `Resolução baixa: o arquivo sai com ${out.w} px de largura e pode ficar borrado no site. Diminua o zoom ou use uma foto maior.` : null)
              ?? (work ? `Arquivo final: ${out.w} × ${out.h} px` : '')}
          </span>
          <div className="img-editor-buttons">
            <button type="button" className="btn" onClick={onClose} disabled={!!busy}>Cancelar</button>
            {mode === 'new' && !whole && (
              <button type="button" className="btn" onClick={() => void apply(true)} disabled={!work || !!busy} title="Sobe a foto sem cortar; o site usa o ponto do quadro como foco">Usar a foto inteira</button>
            )}
            <button type="button" className="btn btn-solid" onClick={() => void apply(false)} disabled={!work || !!busy}>
              <Check size={14} /> {mode === 'new' ? 'Usar esta foto' : 'Aplicar'}
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  ) as unknown as React.ReactElement; // @types/react-dom puxa outra versão de @types/react (o PopupDialog faz igual)
}
