import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { MAX_DAYS, monthCells, periodLabel, presets, rangeOf, samePeriod, spanDays } from '../../lib/period';
import { todayBR } from '../../../../shared/lib/day';
import type { Period } from '../../lib/period';

const WEEKDAYS = ['SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB', 'DOM'];
const monthName = (y: number, m: number) => { const s = new Date(Date.UTC(y, m, 15)).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }); return s.charAt(0).toUpperCase() + s.slice(1); };

/** Botão com o período escolhido; abre atalhos (7, 14, 28, 90 dias, este mês, mês passado) e um calendário em que
 *  o primeiro clique marca o início e o segundo o fim. Só vale depois de Aplicar. */
export function PeriodPicker({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [view, setView] = useState(() => ({ y: Number(value.to.slice(0, 4)), m: Number(value.to.slice(5, 7)) - 1 }));
  const box = useRef<HTMLDivElement>(null);
  const today = todayBR();

  const show = () => {
    setDraft(value);
    setAnchor(null);
    setView({ y: Number(value.to.slice(0, 4)), m: Number(value.to.slice(5, 7)) - 1 });
    setOpen(true);
  };
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', out);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', out); document.removeEventListener('keydown', esc); };
  }, [open]);

  const pick = (day: string) => {
    if (anchor === null) {
      setAnchor(day);
      setDraft({ from: day, to: day });
    } else {
      setDraft(rangeOf(anchor, day));
      setAnchor(null);
    }
  };
  const shown = anchor && hover ? rangeOf(anchor, hover) : draft;
  const move = (n: number) => setView(({ y, m }) => ({ y: m + n < 0 ? y - 1 : m + n > 11 ? y + 1 : y, m: (m + n + 12) % 12 }));
  const atLastMonth = view.y * 12 + view.m >= Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1;
  const list = presets(today);
  const apply = () => { onChange(draft); close(); };

  return (
    <div className="og-picker-wrap" ref={box}>
      <button type="button" className="og-picker-btn" aria-haspopup="dialog" aria-expanded={open} onClick={() => (open ? close() : show())}>
        <CalendarDays size={15} />
        <span>{periodLabel(value)}</span>
        <ChevronDown size={14} className="og-picker-chev" />
      </button>
      {open && (
        <div className="og-picker" role="dialog" aria-label="Escolher período">
          <div className="og-picker-presets" role="group" aria-label="Atalhos">
            {list.map((p) => (
              <button key={p.id} type="button" aria-pressed={samePeriod(p.period, draft)} onClick={() => { setDraft(p.period); setAnchor(null); setView({ y: Number(p.period.to.slice(0, 4)), m: Number(p.period.to.slice(5, 7)) - 1 }); }}>
                {p.label}
              </button>
            ))}
          </div>
          <div className="og-picker-main">
            <div className="date-calendar-head">
              <button type="button" aria-label="Mês anterior" onClick={() => move(-1)}><ChevronLeft size={16} /></button>
              <strong>{monthName(view.y, view.m)}</strong>
              <button type="button" aria-label="Próximo mês" disabled={atLastMonth} onClick={() => move(1)}><ChevronRight size={16} /></button>
            </div>
            <div className="date-calendar-grid date-weekdays">{WEEKDAYS.map((d) => <span key={d}>{d}</span>)}</div>
            <div className="date-calendar-grid og-picker-days" onMouseLeave={() => setHover(null)}>
              {monthCells(view.y, view.m).map((d, i) => {
                if (!d) return <span key={i} />;
                const inRange = d >= shown.from && d <= shown.to;
                const edge = d === shown.from || d === shown.to;
                return (
                  <button
                    key={d}
                    type="button"
                    disabled={d > today}
                    className={`${inRange ? 'in-range' : ''} ${edge ? 'selected' : ''} ${d === today ? 'today' : ''}`}
                    aria-pressed={edge}
                    aria-label={new Date(`${d}T12:00:00Z`).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', timeZone: 'UTC' })}
                    onMouseEnter={() => setHover(d)}
                    onClick={() => pick(d)}
                  >
                    {Number(d.slice(8))}
                  </button>
                );
              })}
            </div>
            <p className="og-picker-sum">
              {anchor ? 'Agora clique no último dia.' : `${periodLabel(draft)} · ${spanDays(draft)} ${spanDays(draft) === 1 ? 'dia' : 'dias'}`}
              <span>Até {MAX_DAYS} dias. Compara com os {spanDays(draft)} dias antes.</span>
            </p>
            <div className="date-editor-actions">
              <button type="button" className="btn btn-sm" onClick={close}>Cancelar</button>
              <button type="button" className="btn btn-sm btn-solid" disabled={anchor !== null} onClick={apply}>Aplicar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
