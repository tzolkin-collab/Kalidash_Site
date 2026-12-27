import { DEV_DOCS as BASE_DEV_DOCS } from './devDocs.ts';
import { TEAM_DOCS as BASE_TEAM_DOCS } from './teamDocs.ts';
import { AUTOMATION_DEV_DOC, AUTOMATION_TEAM_DOC } from './automationDocs.ts';
import { ONBOARDING_TEAM_DOCS } from './onboardingDocs.ts';
import { CRM_VIDEO_DOC, withCrmVideos } from './crmVideoDocs.ts';
import type { DocArea, DocAudience, DocBlock, DocSection } from './types.ts';

// Os vídeos vêm logo depois do "Comece por aqui": é a primeira coisa que quem chega procura. Cada aula também
// entra na página escrita do assunto dela.
const [START_HERE, ...OTHER_TEAM_DOCS] = withCrmVideos(BASE_TEAM_DOCS);
export const TEAM_DOCS: DocSection[] = [START_HERE, CRM_VIDEO_DOC, ...OTHER_TEAM_DOCS, ...ONBOARDING_TEAM_DOCS, AUTOMATION_TEAM_DOC];
export const DEV_DOCS: DocSection[] = [...BASE_DEV_DOCS, AUTOMATION_DEV_DOC];
export const ALL_DOCS: DocSection[] = [...TEAM_DOCS, ...DEV_DOCS];
export const DOC_AREAS: readonly DocArea[] = ['CRM & Vendas', 'Marketing & Métricas', 'Conteúdo & Conexões'] as const;

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

function extractBlockText(block: DocBlock): string {
  switch (block.kind) {
    case 'heading':
      return block.text;
    case 'prose':
      return block.paragraphs.join(' ');
    case 'callout':
      return `${block.title} ${block.body}`;
    case 'steps':
      return `${block.title ?? ''} ${block.items.map((i) => `${i.title} ${i.description}`).join(' ')}`;
    case 'table':
      return `${block.caption ?? ''} ${block.columns.join(' ')} ${block.rows.flat().join(' ')}`;
    case 'cards':
      return block.items.map((c) => `${c.title} ${c.subtitle ?? ''} ${c.description} ${c.meta ?? ''}`).join(' ');
    case 'code':
      return `${block.title ?? ''} ${block.language} ${block.code}`;
    case 'checklist':
      return `${block.title ?? ''} ${block.items.map((i) => `${i.label} ${i.detail}`).join(' ')}`;
    case 'faq':
      return block.items.map((q) => `${q.question} ${q.answer}`).join(' ');
    case 'videos':
      return block.items.map((v) => `${v.title} ${v.caption}`).join(' ');
  }
}

export function getDocById(id?: string): DocSection {
  if (!id) return ALL_DOCS[0];
  return ALL_DOCS.find((doc) => doc.id === id) ?? ALL_DOCS[0];
}

export function searchDocs(
  query: string,
  audience: DocAudience | 'all' = 'all',
  area: DocArea | 'all' = 'all',
): DocSection[] {
  const normalizedQuery = normalize(query);
  const terms = normalizedQuery ? normalizedQuery.split(/\s+/).filter(Boolean) : [];

  const found = ALL_DOCS.filter((doc) => {
    if (audience !== 'all' && doc.audience !== audience) return false;
    if (area !== 'all' && (!doc.areas || !doc.areas.includes(area))) return false;
    if (terms.length === 0) return true;

    const haystack = normalize([
      doc.title,
      doc.subtitle,
      doc.summary,
      doc.group,
      doc.keywords.join(' '),
      doc.areas?.join(' ') ?? '',
      ...doc.blocks.map(extractBlockText),
    ].join(' '));

    return terms.every((term) => haystack.includes(term));
  });
  if (terms.length === 0) return found;
  // Capítulo com o termo no título vem antes de quem só o cita no texto.
  const inTitle = (doc: DocSection) => terms.every((term) => normalize(doc.title).includes(term));
  return [...found.filter(inTitle), ...found.filter((doc) => !inTitle(doc))];
}

export function getAdjacentDocs(section: DocSection): { prev: DocSection | null; next: DocSection | null } {
  const groupDocs = section.audience === 'team' ? TEAM_DOCS : DEV_DOCS;
  const idx = groupDocs.findIndex((d) => d.id === section.id);
  if (idx === -1) return { prev: null, next: null };
  return {
    prev: idx > 0 ? groupDocs[idx - 1] : null,
    next: idx < groupDocs.length - 1 ? groupDocs[idx + 1] : null,
  };
}
