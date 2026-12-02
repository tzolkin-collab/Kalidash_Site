import type { LucideIcon } from 'lucide-react';
import { BookOpen, ChartLine, ClipboardList, FolderDown, Inbox, Kanban, LayoutDashboard, ListChecks, Mail, MailOpen, Megaphone, Newspaper, Plug, UserCheck, Users, Zap } from 'lucide-react';

/** beta: tela ainda em teste (mostra o selo "Beta" na barra lateral). Tirar quando ela salvar e rodar no servidor de verdade. */
export type NavItem = { path: string; label: string; Icon: LucideIcon; beta?: boolean };
export type NavGroup = { title?: string; items: NavItem[] };

// Ordem e agrupamento da barra lateral. Ver docs/dominio.md §10.
export const NAV_GROUPS: NavGroup[] = [
  {
    items: [
      { path: '/dashboard', label: 'Dashboard', Icon: LayoutDashboard },
      { path: '/analytics', label: 'Analytics', Icon: ChartLine },
      { path: '/trafego', label: 'Tráfego', Icon: Megaphone },
    ],
  },
  {
    title: 'CRM',
    items: [
      { path: '/leads', label: 'Leads', Icon: Inbox },
      { path: '/oportunidades', label: 'Oportunidades', Icon: Kanban },
      { path: '/tarefas', label: 'Tarefas', Icon: ListChecks },
      { path: '/pessoas-empresas', label: 'Pessoas & Empresas', Icon: Users },
      { path: '/clientes', label: 'Clientes', Icon: UserCheck },
      { path: '/emails', label: 'E-mails', Icon: Mail },
    ],
  },
  {
    title: 'Conteúdo e conexões',
    items: [
      { path: '/blog', label: 'Blog', Icon: Newspaper },
      { path: '/materiais', label: 'Materiais', Icon: FolderDown },
      { path: '/formularios', label: 'Formulários', Icon: ClipboardList, beta: true },
      { path: '/newsletter', label: 'Newsletter', Icon: MailOpen },
      { path: '/automacoes', label: 'Automações', Icon: Zap, beta: true },
      { path: '/projetos', label: 'Projetos conectados', Icon: Plug, beta: true },
    ],
  },
  {
    title: 'Ajuda',
    items: [
      { path: '/docs', label: 'Documentação', Icon: BookOpen },
    ],
  },
];

/** Uma rota está ativa quando o caminho é o dela ou começa por ele (ex.: /tarefas/q4). */
export const isActive = (current: string, item: string) => current === item || current.startsWith(`${item}/`);
