import type { LucideIcon } from 'lucide-react';
import {
  Award, Bookmark, Briefcase, Building2, CalendarDays, CheckCircle2, Clock, Crown, Flag, Flame,
  Globe, Handshake, Heart, Layers, ListChecks, MapPin, Megaphone, MessageSquare, Package, Phone,
  Rocket, Shield, Sparkles, Star, Tag, Target, UserRound, Zap,
} from 'lucide-react';

export const TAG_ICON_ENTRIES: { id: string; label: string; Icon: LucideIcon }[] = [
  { id: 'UserRound', label: 'Pessoa', Icon: UserRound },
  { id: 'Tag', label: 'Etiqueta', Icon: Tag },
  { id: 'Briefcase', label: 'Negócio', Icon: Briefcase },
  { id: 'CalendarDays', label: 'Evento', Icon: CalendarDays },
  { id: 'ListChecks', label: 'Tarefa', Icon: ListChecks },
  { id: 'Sparkles', label: 'Destaque', Icon: Sparkles },
  { id: 'Star', label: 'Estrela', Icon: Star },
  { id: 'Flame', label: 'Quente', Icon: Flame },
  { id: 'Flag', label: 'Marco', Icon: Flag },
  { id: 'Target', label: 'Meta', Icon: Target },
  { id: 'Crown', label: 'VIP', Icon: Crown },
  { id: 'Heart', label: 'Favorito', Icon: Heart },
  { id: 'Bookmark', label: 'Salvo', Icon: Bookmark },
  { id: 'Zap', label: 'Rápido', Icon: Zap },
  { id: 'Globe', label: 'Site', Icon: Globe },
  { id: 'Building2', label: 'Empresa', Icon: Building2 },
  { id: 'MapPin', label: 'Região', Icon: MapPin },
  { id: 'Layers', label: 'Segmento', Icon: Layers },
  { id: 'Shield', label: 'Proteção', Icon: Shield },
  { id: 'Award', label: 'Prêmio', Icon: Award },
  { id: 'Clock', label: 'Prazo', Icon: Clock },
  { id: 'CheckCircle2', label: 'Concluído', Icon: CheckCircle2 },
  { id: 'MessageSquare', label: 'Mensagem', Icon: MessageSquare },
  { id: 'Phone', label: 'Contato', Icon: Phone },
  { id: 'Megaphone', label: 'Campanha', Icon: Megaphone },
  { id: 'Rocket', label: 'Crescimento', Icon: Rocket },
  { id: 'Package', label: 'Plano', Icon: Package },
  { id: 'Handshake', label: 'Parceria', Icon: Handshake },
];

const ICON_MAP = new Map<string, LucideIcon>(TAG_ICON_ENTRIES.map((e) => [e.id, e.Icon]));

export function resolveTagIcon(name?: string): LucideIcon | null {
  if (!name || name === 'none') return null;
  return ICON_MAP.get(name) ?? Tag;
}

export const TAG_STYLE_PRESETS: { name: string; color: string; bgColor: string; borderColor: string }[] = [
  { name: 'Roxo', color: '#635bff', bgColor: '#efedff', borderColor: '#c9c5ff' },
  { name: 'Azul', color: '#1d4ed8', bgColor: '#e8f1ff', borderColor: '#bfdbfe' },
  { name: 'Verde', color: '#0f766e', bgColor: '#e6f6f4', borderColor: '#99f6e4' },
  { name: 'Âmbar', color: '#b45309', bgColor: '#fef3c7', borderColor: '#fde68a' },
  { name: 'Vermelho', color: '#be123c', bgColor: '#ffe4e6', borderColor: '#fecdd3' },
  { name: 'Rosa', color: '#a21caf', bgColor: '#fae8ff', borderColor: '#f5d0fe' },
  { name: 'Ardósia', color: '#475569', bgColor: '#f1f5f9', borderColor: '#cbd5e1' },
  { name: 'Neutro', color: '#374151', bgColor: 'transparent', borderColor: '#cbd5e1' },
];
