import { useCallback, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import {
  WEEKDAY_SHORT,
  addDays,
  addMonths,
  formatDayHeading,
  formatMonthTitle,
  formatWeekRange,
  monthGrid,
  parseDateKey,
  toDateKey,
  weekDays,
} from './calendarDates';
import type { CalendarCell } from './calendarDates';
import './calendar.css';

export type CalendarMode = 'month' | 'week';

type CalendarViewProps<T> = {
  items: T[];
  getKey: (item: T) => string;
  getDateKey: (item: T) => string | null;
  renderItem: (item: T, opts: { compact: boolean }) => ReactNode;
  renderAgendaItem?: (item: T) => ReactNode;
  onCreateOnDate?: (dateKey: string) => void;
  createLabel?: string;
  defaultMode?: CalendarMode;
  emptyDayText?: string;
  extraActions?: ReactNode;
  ariaLabel?: string;
};

const MONTH_CELL_LIMIT = 3;

export default function CalendarView<T>({
  items,
  getKey,
  getDateKey,
  renderItem,
  renderAgendaItem,
  onCreateOnDate,
  createLabel = 'Nova tarefa neste dia',
  defaultMode = 'month',
  emptyDayText = 'Nenhum item agendado para este dia.',
  extraActions,
  ariaLabel = 'Calendário',
}: CalendarViewProps<T>) {
  const [todayKey] = useState(() => toDateKey(new Date()));
  const [mode, setMode] = useState<CalendarMode>(defaultMode);
  const [anchorKey, setAnchorKey] = useState(todayKey);
  const [selectedKey, setSelectedKey] = useState(todayKey);
  const [agendaExpanded, setAgendaExpanded] = useState(false);

  const gridRef = useRef<HTMLDivElement>(null);

  const anchorDate = useMemo(() => parseDateKey(anchorKey), [anchorKey]);
  const anchorYear = anchorDate.getFullYear();
  const anchorMonth = anchorDate.getMonth();

  const cells = useMemo<CalendarCell[]>(() => {
    if (mode === 'week') return weekDays(anchorKey, todayKey);
    return monthGrid(anchorYear, anchorMonth, todayKey);
  }, [mode, anchorKey, anchorYear, anchorMonth, todayKey]);

  const rows = useMemo(() => {
    const out: CalendarCell[][] = [];
    for (let i = 0; i < cells.length; i += 7) out.push(cells.slice(i, i + 7));
    return out;
  }, [cells]);

  const byDay = useMemo(() => {
    const map = new Map<string, T[]>();
    for (const item of items) {
      const k = getDateKey(item);
      if (!k) continue;
      const list = map.get(k);
      if (list) list.push(item);
      else map.set(k, [item]);
    }
    return map;
  }, [items, getDateKey]);

  const heading = mode === 'month' ? formatMonthTitle(anchorYear, anchorMonth) : formatWeekRange(cells);

  const syncAnchorToDay = useCallback((nextKey: string) => {
    const d = parseDateKey(nextKey);
    if (Number.isNaN(d.getTime())) return;
    if (mode === 'week') {
      setAnchorKey(nextKey);
    } else if (d.getMonth() !== anchorMonth || d.getFullYear() !== anchorYear) {
      setAnchorKey(nextKey);
    }
  }, [mode, anchorMonth, anchorYear]);

  const focusDayCell = useCallback((dateKey: string) => {
    setSelectedKey(dateKey);
    syncAnchorToDay(dateKey);
    requestAnimationFrame(() => {
      const el = gridRef.current?.querySelector<HTMLElement>(`[data-cal-day="${dateKey}"]`);
      if (el) {
        el.focus();
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    });
  }, [syncAnchorToDay]);

  const stepPeriod = (delta: number) => {
    if (mode === 'week') {
      const next = addDays(anchorKey, delta * 7);
      setAnchorKey(next);
      setSelectedKey(next);
      return;
    }
    const { year, month } = addMonths(anchorYear, anchorMonth, delta);
    const next = `${year}-${String(month + 1).padStart(2, '0')}-01`;
    setAnchorKey(next);
    setSelectedKey(next);
  };

  const goToday = () => {
    setAnchorKey(todayKey);
    setSelectedKey(todayKey);
  };

  const handleGridKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.target as HTMLElement | null;
    if (!target || target.matches(':read-write, select, input, textarea')) return;
    if (!target.dataset.calDay) return;

    const current = target.dataset.calDay;
    let nextKey: string | null = null;
    if (e.key === 'ArrowLeft') nextKey = addDays(current, -1);
    else if (e.key === 'ArrowRight') nextKey = addDays(current, 1);
    else if (e.key === 'ArrowUp' && mode === 'month') nextKey = addDays(current, -7);
    else if (e.key === 'ArrowDown' && mode === 'month') nextKey = addDays(current, 7);
    else if (e.key === 'Home') {
      const dayOfWeek = parseDateKey(current).getDay();
      nextKey = addDays(current, -dayOfWeek);
    } else if (e.key === 'End') {
      const dayOfWeek = parseDateKey(current).getDay();
      nextKey = addDays(current, 6 - dayOfWeek);
    } else if (e.key === 'PageUp') {
      if (mode === 'week') nextKey = addDays(current, -7);
      else {
        const d = parseDateKey(current);
        const m = addMonths(d.getFullYear(), d.getMonth(), -1);
        const maxD = new Date(m.year, m.month + 1, 0).getDate();
        nextKey = `${m.year}-${String(m.month + 1).padStart(2, '0')}-${String(Math.min(d.getDate(), maxD)).padStart(2, '0')}`;
      }
    } else if (e.key === 'PageDown') {
      if (mode === 'week') nextKey = addDays(current, 7);
      else {
        const d = parseDateKey(current);
        const m = addMonths(d.getFullYear(), d.getMonth(), 1);
        const maxD = new Date(m.year, m.month + 1, 0).getDate();
        nextKey = `${m.year}-${String(m.month + 1).padStart(2, '0')}-${String(Math.min(d.getDate(), maxD)).padStart(2, '0')}`;
      }
    } else if ((e.key === 'Enter' || e.key === ' ') && onCreateOnDate) {
      e.preventDefault();
      setSelectedKey(current);
      setAgendaExpanded(true);
      return;
    }

    if (nextKey) {
      e.preventDefault();
      focusDayCell(nextKey);
    }
  };

  const selectedItems = byDay.get(selectedKey) ?? [];
  const activeTabKey = cells.some((c) => c.key === selectedKey) ? selectedKey : cells[0]?.key ?? '';

  return (
    <div className={`cal-shell ${mode === 'week' ? 'is-week' : ''}`}>
      <div className="cal-bar">
        <div className="cal-nav">
          <button type="button" className="icon-btn" onClick={() => stepPeriod(-1)} aria-label={mode === 'month' ? 'Mês anterior' : 'Semana anterior'}>
            <ChevronLeft size={16} />
          </button>
          <button type="button" className="btn btn-sm" onClick={goToday}>Hoje</button>
          <button type="button" className="icon-btn" onClick={() => stepPeriod(1)} aria-label={mode === 'month' ? 'Próximo mês' : 'Próxima semana'}>
            <ChevronRight size={16} />
          </button>
          <h2 className="cal-title">{heading}</h2>
        </div>

        <div className="cal-bar-right">
          {extraActions}
          <div className="cal-seg" role="group" aria-label="Modo do calendário">
            <button type="button" className={`cal-seg-btn ${mode === 'month' ? 'active' : ''}`} aria-pressed={mode === 'month'} onClick={() => setMode('month')}>
              Mês
            </button>
            <button type="button" className={`cal-seg-btn ${mode === 'week' ? 'active' : ''}`} aria-pressed={mode === 'week'} onClick={() => setMode('week')}>
              Semana
            </button>
          </div>
        </div>
      </div>

      <div className="cal-frame" ref={gridRef} role="grid" aria-label={ariaLabel} onKeyDown={handleGridKeyDown}>
        <div className="cal-weekdays" role="row">
          {WEEKDAY_SHORT.map((w) => (
            <div key={w} className="cal-weekday" role="columnheader">{w}</div>
          ))}
        </div>

        <div className="cal-rows">
          {rows.map((week, wi) => (
            <div key={week[0]?.key ?? wi} className="cal-row" role="row">
              {week.map((cell) => {
                const dayItems = byDay.get(cell.key) ?? [];
                const visible = mode === 'month' ? dayItems.slice(0, MONTH_CELL_LIMIT) : dayItems;
                const hidden = mode === 'month' ? Math.max(0, dayItems.length - MONTH_CELL_LIMIT) : 0;
                const isSelected = cell.key === selectedKey;

                return (
                  <div
                    key={cell.key}
                    role="gridcell"
                    aria-selected={isSelected}
                    tabIndex={cell.key === activeTabKey ? 0 : -1}
                    data-cal-day={cell.key}
                    className={`cal-cell ${cell.inMonth || mode === 'week' ? '' : 'is-outside'} ${cell.isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => setSelectedKey(cell.key)}
                  >
                    <div className="cal-cell-head">
                      <span className="cal-day-num">{cell.day}</span>
                      {onCreateOnDate && (
                        <button
                          type="button"
                          className="cal-day-add"
                          title={createLabel}
                          aria-label={`${createLabel} (${cell.day})`}
                          onClick={(e) => { e.stopPropagation(); setSelectedKey(cell.key); onCreateOnDate(cell.key); }}
                        >
                          <Plus size={12} />
                        </button>
                      )}
                    </div>

                    <div className="cal-items">
                      {visible.map((item) => (
                        <div key={getKey(item)} onClick={(e) => e.stopPropagation()}>
                          {renderItem(item, { compact: mode === 'month' })}
                        </div>
                      ))}
                      {hidden > 0 && (
                        <button
                          type="button"
                          className="cal-more"
                          onClick={(e) => { e.stopPropagation(); setSelectedKey(cell.key); setAgendaExpanded(true); }}
                        >
                          +{hidden} mais
                        </button>
                      )}
                    </div>

                    {dayItems.length > 0 && (
                      <div className="cal-dots" aria-label={`${dayItems.length} itens`}>
                        <span className="cal-dot-mark" aria-hidden="true" />
                        <span>{dayItems.length}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Agenda do dia selecionado: sempre útil no mobile (via CSS) ou quando o usuário expande um dia cheio */}
      {(selectedItems.length > 0 || agendaExpanded || onCreateOnDate) && (
        <section className="cal-agenda" aria-label={`Agenda de ${formatDayHeading(selectedKey)}`}>
          <header className="cal-agenda-head">
            <h3 className="cal-agenda-title">
              {formatDayHeading(selectedKey)} · <span className="text-muted" style={{ fontWeight: 500 }}>{selectedItems.length} {selectedItems.length === 1 ? 'item' : 'itens'}</span>
            </h3>
            {onCreateOnDate && (
              <button type="button" className="btn btn-sm" onClick={() => onCreateOnDate(selectedKey)}>
                <Plus size={13} /> {createLabel}
              </button>
            )}
          </header>

          {selectedItems.length === 0 ? (
            <p className="cal-agenda-empty">{emptyDayText}</p>
          ) : (
            <div className="cal-agenda-list">
              {selectedItems.map((item) => (
                <div key={getKey(item)}>
                  {renderAgendaItem ? renderAgendaItem(item) : renderItem(item, { compact: false })}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
