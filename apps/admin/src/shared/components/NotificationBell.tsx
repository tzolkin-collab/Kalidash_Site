import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertOctagon, Bell, BellOff, BellRing, Settings, TriangleAlert, Volume2, VolumeX } from 'lucide-react';
import type { Aviso, Categoria } from '../lib/notify';
import {
  clearAll,
  markAllServerRead,
  markServerRead,
  setPush,
  setSound,
  syncServerNotifications,
  unreadCount,
  useAvisos,
  usePushPref,
  useSoundPref,
} from '../lib/notify';
import { useShell } from '../lib/shell';

// Sino da barra lateral (notificacoes.md §1–2): a caixa com as três categorias na mesma linha do
// tempo, mais recente primeiro, com o contador do que não foi lido.

const CATEGORY: Record<Categoria, { label: string; Icon: typeof Bell }> = {
  erro: { label: 'Erro', Icon: AlertOctagon },
  aviso: { label: 'Aviso', Icon: TriangleAlert },
  notificacao: { label: 'Notificação', Icon: BellRing },
};

const DESTINATION: Record<NonNullable<Aviso['entityRef']>['kind'], string> = { lead: '/leads', opportunity: '/oportunidades', person: '/pessoas-empresas', company: '/pessoas-empresas' };

const ago = (iso: string) => {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return 'agora';
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  return new Date(iso).toLocaleDateString('pt-BR');
};

export default function NotificationBell({ onNavigate }: { onNavigate?: () => void }) {
  const [list] = useAvisos();
  const [sound] = useSoundPref();
  const [push] = usePushPref();
  const { navigate } = useShell();
  const [open, setOpen] = useState(false);
  const [pushErr, setPushErr] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const unread = unreadCount(list);

  useEffect(() => {
    void syncServerNotifications();
  }, []);

  useEffect(() => {
    if (!open) return;
    void syncServerNotifications();
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (root.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const go = (a: Aviso) => {
    void markServerRead(a.id);
    if (a.entityRef) {
      navigate(DESTINATION[a.entityRef.kind]);
      setOpen(false);
      onNavigate?.();
    }
  };

  const handlePushToggle = async () => {
    const next = !push;
    const ok = await setPush(next);
    if (next && !ok) {
      const supported = typeof Notification !== 'undefined';
      setPushErr(supported ? 'Permissão de push bloqueada no navegador.' : 'Este navegador não suporta push.');
    } else {
      setPushErr('');
    }
  };

  const openSettings = () => {
    setOpen(false);
    navigate('/configuracoes/notificacoes');
    onNavigate?.();
  };

  return (
    <div className="bell" ref={root}>
      <button type="button" className="nav-link bell-trigger" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Bell size={18} className="nav-icon" strokeWidth={2} /> Notificações
        {unread > 0 && <span className="bell-badge" aria-label={`${unread} não ${unread === 1 ? 'lida' : 'lidas'}`}>{unread > 99 ? '99+' : unread}</span>}
      </button>

      {open && createPortal(
        <div ref={panelRef} className="bell-panel" role="dialog" aria-label="Caixa de notificações">
          <div className="bell-head">
            <strong>Notificações</strong>
            <span className="bell-actions">
              <button type="button" className="link-btn" onClick={() => { void markAllServerRead(); }} disabled={unread === 0}>Marcar todas como lidas</button>
              <button type="button" className="link-btn" onClick={clearAll} disabled={list.length === 0}>Limpar</button>
            </span>
          </div>
          <div className="bell-prefs">
            <button type="button" className={`bell-pref-btn ${sound ? 'is-on' : ''}`} aria-pressed={sound} onClick={() => setSound(!sound)}>
              {sound ? <Volume2 size={13} /> : <VolumeX size={13} />}
              {sound ? 'Som ligado' : 'Som mudo'}
            </button>
            <button type="button" className={`bell-pref-btn ${push ? 'is-on' : ''}`} aria-pressed={push} onClick={() => { void handlePushToggle(); }}>
              {push ? <BellRing size={13} /> : <BellOff size={13} />}
              {push ? 'Push ativo' : 'Push desligado'}
            </button>
            <button type="button" className="bell-pref-link" onClick={openSettings}>
              <Settings size={13} /> Configurar
            </button>
          </div>
          {pushErr && <p className="bell-pref-err" role="alert">{pushErr}</p>}
          {list.length === 0 ? (
            <p className="bell-empty">Nada por aqui. Erros, avisos e notificações aparecem nesta caixa.</p>
          ) : (
            <ul className="bell-list">
              {list.map((a) => {
                const { label, Icon } = CATEGORY[a.category];
                return (
                  <li key={a.id}>
                    <button type="button" className={`bell-item cat-${a.category} ${a.read ? '' : 'unread'}`} onClick={() => go(a)}>
                      <Icon size={16} className="bell-icon" aria-hidden="true" />
                      <span className="bell-text">
                        <span className="bell-title">{a.title}</span>
                        {a.detail && <span className="bell-detail">{a.detail}</span>}
                        <span className="bell-meta">{label} · {ago(a.at)}</span>
                      </span>
                      {!a.read && <span className="bell-dot" aria-hidden="true" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>,
        document.body,
      ) as unknown as ReactNode}
    </div>
  );
}
