import { Menu } from 'lucide-react';
import { MOBILE_DOCK, isActive } from '../../nav';

/** Barra de baixo do celular: as telas do dia a dia e o menu com o resto. Só aparece até 768px (pages.css). */
export default function MobileDock({ path, menuOpen, onMenu, onNavigate }: { path: string; menuOpen: boolean; onMenu: () => void; onNavigate: () => void }) {
  const current = path === '/' ? '/dashboard' : path;
  const found = MOBILE_DOCK.findIndex((it) => isActive(current, it.path));
  // Tela que não está na barra veio do menu: é ele que fica marcado.
  const index = menuOpen || found < 0 ? MOBILE_DOCK.length : found;
  return (
    <nav className="dock" aria-label="Atalhos">
      <span className="dock-sel" aria-hidden="true" style={{ translate: `${index * 100}% 0` }} />
      {MOBILE_DOCK.map(({ path: to, label, Icon }, i) => (
        <a
          key={to}
          href={`#${to}`}
          className="dock-item"
          data-on={i === index || undefined}
          aria-current={i === found ? 'page' : undefined}
          onClick={(e) => {
            onNavigate();
            // Tocar na tela em que já se está volta ao começo dela.
            if (current !== to) return;
            e.preventDefault();
            document.querySelector('.main-content .page')?.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        >
          <Icon size={22} strokeWidth={i === index ? 2.2 : 1.8} aria-hidden="true" />
          <span>{label}</span>
        </a>
      ))}
      <button type="button" className="dock-item" data-on={index === MOBILE_DOCK.length || undefined} aria-expanded={menuOpen} onClick={onMenu}>
        <Menu size={22} strokeWidth={index === MOBILE_DOCK.length ? 2.2 : 1.8} aria-hidden="true" />
        <span>Menu</span>
      </button>
    </nav>
  );
}
