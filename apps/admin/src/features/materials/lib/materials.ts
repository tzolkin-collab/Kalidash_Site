import { apiFetch } from '../../../shared/api/http';

// Materiais Kalidash (apps/api/internal/materials): páginas de entrega de materiais no site, em /materiais/<slug>.

export type MaterialAccess = 'FREE' | 'CODE';
export type MaterialFile = { name: string; url: string; size: number; type: string };
export type MaterialLink = { label: string; url: string };

export type Material = {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  body?: string;
  bodyJson?: string | null;
  coverImageUrl?: string | null;
  coverImagePos: number;
  published: boolean;
  access: MaterialAccess;
  codes?: string[];
  files: MaterialFile[];
  links: MaterialLink[];
  gateTitle: string;
  gateText: string;
  buttonLabel: string;
  seoTitle?: string | null;
  seoDescription?: string | null;
  noindex: boolean;
  /** pedir nome, e-mail e WhatsApp (formulário "Material") antes de abrir; o envio vira lead */
  requireForm: boolean;
  /** formulário que o material pede (Formulários); vazio = o padrão dos materiais */
  formId?: string;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string | null;
  updatedBy?: string;
};

export type MaterialInput = Omit<Material, 'id' | 'createdAt' | 'updatedAt' | 'publishedAt' | 'updatedBy' | 'codes' | 'coverImageUrl' | 'seoTitle' | 'seoDescription'> & {
  codes: string[];
  coverImageUrl: string;
  seoTitle: string;
  seoDescription: string;
};

const BASE = '/api/materials';

async function fail(res: Response, what: string): Promise<never> {
  const body = await res.json().catch(() => null);
  if (body && typeof body.error === 'string') throw new Error(body.error);
  if (res.status === 403) throw new Error('Você não tem permissão para isso (escrever no blog).');
  throw new Error(`Não foi possível ${what} (${res.status}).`);
}

export async function listMaterials(): Promise<Material[]> {
  const res = await apiFetch(BASE, { credentials: 'include' });
  if (!res.ok) return fail(res, 'listar os materiais');
  return res.json();
}

export async function getMaterial(id: string): Promise<Material> {
  const res = await apiFetch(`${BASE}/${encodeURIComponent(id)}`, { credentials: 'include' });
  if (!res.ok) return fail(res, 'abrir o material');
  return res.json();
}

export async function saveMaterial(id: string | null, input: MaterialInput): Promise<Material> {
  const res = await apiFetch(id ? `${BASE}/${encodeURIComponent(id)}` : BASE, {
    method: id ? 'PUT' : 'POST',
    credentials: 'include',
    json: input,
  });
  if (!res.ok) return fail(res, 'salvar o material');
  return res.json();
}

export async function deleteMaterial(id: string): Promise<void> {
  const res = await apiFetch(`${BASE}/${encodeURIComponent(id)}`, { method: 'DELETE', credentials: 'include' });
  if (!res.ok) return fail(res, 'excluir o material');
}

export const MAX_MATERIAL_FILE_MB = 50;
export const MATERIAL_FILE_ACCEPT = '.pdf,.zip,.csv,.txt,.md,.xlsx,.xls,.docx,.doc,.pptx,.ppt,.png,.jpg,.jpeg,.webp,.gif,.mp3,.mp4,.json';

export async function uploadMaterialFile(file: File): Promise<MaterialFile> {
  if (file.size > MAX_MATERIAL_FILE_MB * 1024 * 1024) throw new Error(`${file.name}: maior que ${MAX_MATERIAL_FILE_MB} MB.`);
  const form = new FormData();
  form.append('file', file);
  const res = await apiFetch(`${BASE}/upload`, { method: 'POST', credentials: 'include', body: form });
  if (!res.ok) return fail(res, `subir ${file.name}`);
  return res.json();
}

/** Mesma regra da API: sem espaços nem acentos, minúsculas ("138 DR" vira "138dr"). */
export function normalizeCode(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, '');
}

export function fileSize(bytes: number): string {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
}

// Sem letras e números que se confundem (0/o, 1/l/i), para a pessoa copiar do vídeo sem errar.
const CODE_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';

/** Código curto e aleatório (ex.: "k7m2qa"), criado sozinho para todo material por código. */
export function generateCode(length = 6): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
}

/** Textos da tela de código do site (/materiais): uma tela só para todos os materiais. */
export type MaterialSettings = { gateTitle: string; gateText: string; buttonLabel: string };

export async function getMaterialSettings(): Promise<{ settings: MaterialSettings; defaults: MaterialSettings }> {
  const res = await apiFetch(`${BASE}/settings`, { credentials: 'include' });
  if (!res.ok) return fail(res, 'abrir a tela de código');
  return res.json();
}

export async function saveMaterialSettings(s: MaterialSettings): Promise<{ settings: MaterialSettings; defaults: MaterialSettings }> {
  const res = await apiFetch(`${BASE}/settings`, {
    method: 'PUT', credentials: 'include', json: s,
  });
  if (!res.ok) return fail(res, 'salvar a tela de código');
  return res.json();
}

export function emptyMaterial(): Material {
  const now = new Date().toISOString();
  return {
    id: '', title: '', slug: '', excerpt: '', body: '', bodyJson: null, coverImageUrl: null, coverImagePos: 50, published: false,
    access: 'CODE', codes: [generateCode()], files: [], links: [], gateTitle: '', gateText: '', buttonLabel: '', seoTitle: null, seoDescription: null,
    noindex: false, requireForm: true, createdAt: now, updatedAt: now,
  };
}
