import TagChip from '../../features/tags/components/TagChip';
import { Building2, User } from 'lucide-react';
import type { Opportunity } from '../types';

// A etapa (StageBadge) mora com os outros selos, em components/badges.tsx.

/** Empresa (B2B) mostra o prédio e o contato embaixo; Pessoa (B2C) mostra a pessoa. */
export function ClientCell({ opp }: { opp: Opportunity }) {
  const isCompany = Boolean(opp.companyName);
  const primary = isCompany ? opp.companyName : opp.contactName || 'Sem contato';
  const avatar = isCompany ? opp.companyLogo : opp.contactAvatar;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
      {avatar ? (
        <img src={avatar} alt="" style={{ width: '20px', height: '20px', borderRadius: '50%' }} />
      ) : (
        <div
          title={isCompany ? 'Empresa' : 'Pessoa'}
          style={{ width: '20px', height: '20px', borderRadius: '50%', background: 'var(--bg-surface-hover)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
        >
          {isCompany ? <Building2 size={11} color="var(--text-muted)" /> : <User size={11} color="var(--text-muted)" />}
        </div>
      )}
      <div>
        <div className="text-sm font-medium">{primary}</div>
        {isCompany && opp.contactName && <div className="text-xs text-muted">{opp.contactName}</div>}
      </div>
    </div>
  );
}

export function Tags({ tags }: { tags?: string[] }) {
  if (!tags || tags.length === 0) return <span className="text-muted">—</span>;
  return (
    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
      {tags.map((t) => <TagChip key={t} name={t} />)}
    </div>
  );
}

export function Owner({ opp }: { opp: Opportunity }) {
  if (!opp.ownerName) return <span className="text-muted">Não atribuído</span>;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
      {opp.ownerAvatar
        ? <img src={opp.ownerAvatar} alt="" style={{ width: '20px', height: '20px', borderRadius: '50%' }} />
        : <User size={14} color="var(--text-muted)" />}
      <span className="text-sm">{opp.ownerName}</span>
    </div>
  );
}
