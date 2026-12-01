import { createElement } from 'react';
import { Briefcase, CalendarDays, ListChecks, Tag, UserRound, X } from 'lucide-react';
import { CATEGORY_ORDER, categoryMetaOf, categoryOf } from '../lib/tagCatalog';
import type { BuiltInTagCategory, CustomTagCategory, TagCategory, TagFontSize, TagRadius } from '../lib/tagCatalog';
import { resolveTagIcon } from '../lib/tagIcons';
import { useTagCatalog, useTagCategories } from '../lib/tagSync';

const ICON = { PROFILE: Briefcase, EVENT: CalendarDays, TASK: ListChecks, ROLE: UserRound } as const;
const RADIUS_PX: Record<TagRadius, string> = { sm: '4px', md: '6px', lg: '10px', pill: '999px' };
const FONT_PX: Record<TagFontSize, string> = { xs: '11px', sm: '12px', md: '13px' };

export default function TagChip({
  name,
  category,
  styleOverride,
  onRemove,
  removeDisabled,
  removeTitle,
  title,
}: {
  name: string;
  category?: TagCategory;
  styleOverride?: Partial<CustomTagCategory>;
  onRemove?: () => void;
  removeDisabled?: boolean;
  removeTitle?: string;
  title?: string;
}) {
  const catalog = useTagCatalog();
  const customCats = useTagCategories();
  const cat = category ?? categoryOf(name, catalog);
  const isBuiltIn = !styleOverride && CATEGORY_ORDER.includes(cat as BuiltInTagCategory);
  const baseMeta = categoryMetaOf(cat, customCats);
  const meta = styleOverride ? { ...baseMeta, ...styleOverride } : baseMeta;
  const BuiltInIcon = isBuiltIn && cat !== 'GENERAL' ? ICON[cat as Exclude<BuiltInTagCategory, 'GENERAL'>] : null;
  const customIconComponent = !isBuiltIn && meta.icon !== 'none' ? (resolveTagIcon(meta.icon) ?? Tag) : null;

  const customStyle = !isBuiltIn
    ? ({
        '--tc': meta.color ?? '#635bff',
        ...(meta.bgColor ? { '--tc-bg': meta.bgColor } : {}),
        ...(meta.borderColor ? { '--tc-border': meta.borderColor } : {}),
        ...(meta.radius ? { '--tc-radius': RADIUS_PX[meta.radius] } : {}),
        ...(meta.fontSize ? { '--tc-fs': FONT_PX[meta.fontSize] } : {}),
      } as React.CSSProperties)
    : undefined;

  return (
    <span
      className="tagc"
      data-cat={isBuiltIn ? cat : 'CUSTOM'}
      style={customStyle}
      title={title ?? `${meta.label}: ${name}`}
    >
      {BuiltInIcon && <BuiltInIcon size={11} aria-hidden="true" className="tagc-icon" />}
      {customIconComponent && createElement(customIconComponent, { size: 11, 'aria-hidden': true, className: 'tagc-icon' })}
      <span className="tagc-text">{name}</span>
      {onRemove && (
        <button type="button" className="tagc-x" disabled={removeDisabled} title={removeTitle ?? `Remover ${name}`} onClick={onRemove} aria-label={`Remover ${name}`}><X size={11} /></button>
      )}
    </span>
  );
}
