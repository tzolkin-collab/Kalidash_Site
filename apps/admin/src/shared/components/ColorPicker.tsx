import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { DEFAULT_COLOR_SWATCHES, hexToHsv, hsvToHex, normalizeHex } from '../lib/color';
import type { Hsv } from '../lib/color';

type Props = {
  value: string;
  onChange: (next: string) => void;
  ariaLabel: string;
  swatches?: string[];
  allowTransparent?: boolean;
  transparentLabel?: string;
  fallbackColor?: string;
  compact?: boolean;
};

const POPOVER_W = 248;
const POPOVER_H = 304;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Seletor de cores customizado com área 2D (saturação/brilho), barra de matiz, hex e paleta rápida.
 */
export default function ColorPicker({
  value,
  onChange,
  ariaLabel,
  swatches = DEFAULT_COLOR_SWATCHES,
  allowTransparent = false,
  transparentLabel = 'Transparente',
  fallbackColor = '#635bff',
  compact = false,
}: Props) {
  const isTransparent = value === 'transparent';
  const normalized = normalizeHex(value) ?? fallbackColor;

  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(normalized));
  const [hexDraft, setHexDraft] = useState<string>(() => (isTransparent ? '' : normalized.toUpperCase()));
  const [trackedValue, setTrackedValue] = useState<string>(value);
  const popoverRef = useRef<HTMLDivElement>(null);

  if (value !== trackedValue) {
    setTrackedValue(value);
    if (value === 'transparent') {
      setHexDraft('');
    } else {
      const nextNorm = normalizeHex(value);
      if (nextNorm) {
        const parsed = hexToHsv(nextNorm);
        setHsv((cur) => ({ h: parsed.s === 0 || parsed.v === 0 ? cur.h : parsed.h, s: parsed.s, v: parsed.v }));
        setHexDraft(nextNorm.toUpperCase());
      }
    }
  }

  const open = Boolean(anchor);

  useLayoutEffect(() => {
    if (!anchor) return;
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const below = window.innerHeight - r.bottom;
      const top = below < POPOVER_H && r.top > below ? Math.max(8, r.top - POPOVER_H - 6) : r.bottom + 6;
      const left = Math.min(Math.max(8, r.left), window.innerWidth - POPOVER_W - 8);
      setPos({ top, left });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor]);

  useEffect(() => {
    if (!anchor) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target) || anchor.contains(target)) return;
      setAnchor(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setAnchor(null);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [anchor]);

  const applyHsv = (next: Hsv) => {
    setHsv(next);
    const hex = hsvToHex(next);
    setHexDraft(hex.toUpperCase());
    onChange(hex);
  };

  const pickSv = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    const s = clamp01((e.clientX - r.left) / r.width) * 100;
    const v = (1 - clamp01((e.clientY - r.top) / r.height)) * 100;
    applyHsv({ h: hsv.h, s, v });
  };

  const pickHue = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width <= 0) return;
    const h = clamp01((e.clientX - r.left) / r.width) * 359.9;
    applyHsv({ h, s: hsv.s, v: hsv.v });
  };

  const handleHexInput = (raw: string) => {
    setHexDraft(raw);
    const parsed = normalizeHex(raw);
    if (parsed && raw.trim().replace(/^#/, '').length === 6) {
      const nextHsv = hexToHsv(parsed);
      setHsv((cur) => ({ h: nextHsv.s === 0 || nextHsv.v === 0 ? cur.h : nextHsv.h, s: nextHsv.s, v: nextHsv.v }));
      onChange(parsed);
    }
  };

  const commitHexDraft = () => {
    const parsed = normalizeHex(hexDraft);
    if (parsed) {
      const nextHsv = hexToHsv(parsed);
      setHsv((cur) => ({ h: nextHsv.s === 0 || nextHsv.v === 0 ? cur.h : nextHsv.h, s: nextHsv.s, v: nextHsv.v }));
      setHexDraft(parsed.toUpperCase());
      onChange(parsed);
    } else {
      setHexDraft(isTransparent ? '' : normalized.toUpperCase());
    }
  };

  const activeColor = hsvToHex(hsv);

  return (
    <>
      <button
        type="button"
        className={`cp-trigger ${compact ? 'is-compact' : ''} ${open ? 'is-open' : ''}`}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={(e) => setAnchor((cur) => (cur ? null : e.currentTarget))}
      >
        <span
          className={`cp-swatch ${isTransparent ? 'is-transparent' : ''}`}
          style={isTransparent ? undefined : { backgroundColor: normalized }}
          aria-hidden="true"
        />
        <span className={isTransparent ? 'cp-label-muted' : 'cp-label-hex'}>
          {isTransparent ? transparentLabel : normalized.toUpperCase()}
        </span>
        <ChevronDown size={13} className="cp-caret" aria-hidden="true" />
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            className="cp-popover"
            role="dialog"
            aria-label={ariaLabel}
            style={pos ? { top: pos.top, left: pos.left, width: POPOVER_W } : { visibility: 'hidden' }}
          >
            <div
              className="cp-sv"
              style={{ backgroundColor: `hsl(${hsv.h} 100% 50%)` }}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                pickSv(e);
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) pickSv(e);
              }}
              role="slider"
              aria-label="Saturação e brilho"
              aria-valuetext={`${Math.round(hsv.s)}% saturação, ${Math.round(hsv.v)}% brilho`}
              tabIndex={0}
            >
              <div
                className="cp-sv-thumb"
                style={{ left: `${hsv.s}%`, top: `${100 - hsv.v}%`, backgroundColor: activeColor }}
              />
            </div>

            <div
              className="cp-hue"
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                pickHue(e);
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) pickHue(e);
              }}
              role="slider"
              aria-label="Matiz"
              aria-valuemin={0}
              aria-valuemax={360}
              aria-valuenow={Math.round(hsv.h)}
              tabIndex={0}
            >
              <div
                className="cp-hue-thumb"
                style={{ left: `${(hsv.h / 360) * 100}%`, backgroundColor: `hsl(${hsv.h} 100% 50%)` }}
              />
            </div>

            <div className="cp-hex-row">
              <span
                className={`cp-swatch ${isTransparent ? 'is-transparent' : ''}`}
                style={isTransparent ? undefined : { backgroundColor: normalized }}
                aria-hidden="true"
              />
              <input
                className="cp-hex-input"
                value={hexDraft}
                onChange={(e) => handleHexInput(e.target.value)}
                onBlur={commitHexDraft}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitHexDraft();
                  }
                }}
                placeholder="#635BFF"
                maxLength={7}
                aria-label="Código hexadecimal da cor"
              />
              {allowTransparent && (
                <button
                  type="button"
                  className={`cp-clear-btn ${isTransparent ? 'is-active' : ''}`}
                  onClick={() => onChange(isTransparent ? fallbackColor : 'transparent')}
                >
                  {transparentLabel}
                </button>
              )}
            </div>

            <div className="cp-swatches" role="group" aria-label="Cores rápidas">
              {swatches.map((swatch) => {
                const active = !isTransparent && normalized.toLowerCase() === swatch.toLowerCase();
                return (
                  <button
                    key={swatch}
                    type="button"
                    className={`cp-swatch-btn ${active ? 'is-active' : ''}`}
                    style={{ backgroundColor: swatch }}
                    onClick={() => {
                      const next = hexToHsv(swatch);
                      setHsv(next);
                      setHexDraft(swatch.toUpperCase());
                      onChange(swatch);
                    }}
                    aria-label={`Selecionar cor ${swatch}`}
                    title={swatch.toUpperCase()}
                  >
                    {active && <Check size={11} strokeWidth={3} />}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
