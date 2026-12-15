import { API_URL } from "./api";

export * from "./materialsCore";

// Espelha o struct Material do Go (apps/api/internal/materials). Na rota pública os códigos nunca vêm. Um material por
// código ainda não liberado vem com locked = true, e um que pede os dados antes de abrir (formulário "Material") vem
// com needsForm = true enquanto a pessoa não envia; nos dois casos, sem corpo, arquivos e links.
export type MaterialFile = { name: string; url: string; size: number; type: string };
export type MaterialLink = { label: string; url: string };
export type PublicMaterial = {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  body?: string;
  coverImageUrl?: string | null;
  coverImagePos: number;
  /** capa sem fundo (PNG/WebP com transparência): aparece inteira, sem recorte 16:9 */
  coverTransparent?: boolean;
  access: "FREE" | "CODE";
  /** título, texto e botão da tela que pede os dados, só deste material ("" = os do formulário) */
  gateTitle?: string;
  gateText?: string;
  buttonLabel?: string;
  files: MaterialFile[];
  links: MaterialLink[];
  seoTitle?: string | null;
  seoDescription?: string | null;
  noindex: boolean;
  publishedAt?: string | null;
  updatedAt: string;
  locked?: boolean;
  requireForm?: boolean;
  needsForm?: boolean;
  /** formulário que este material pede (admin > Formulários); vazio = o "Material" padrão */
  formId?: string;
};

// Origem do envio do formulário de um material: vira lead no CRM com esta origem (apps/api/public_leads.go).
export const materialLeadSource = (slug: string) => `site-material-${slug}`;

// Comprovante (token) que abre o material direto, sem código e sem formulário, porque os dados já foram coletados:
// vem do formulário "Material" da própria página ou do banner "Material gratuito" do blog. Fica salvo no navegador,
// por material, e quem já enviou não preenche de novo.
export const materialAccessKey = (slug: string) => `kalidash-material-acesso:${slug}`;
// Sem armazenamento no navegador, o comprovante vai no fragmento do link (#acesso=...), que não sai para o servidor.
export const MATERIAL_ACCESS_HASH = "acesso";
// O material que o banner de um artigo entrega (o que o artigo precisa saber dele).
export type BannerMaterial = { slug: string; title: string; excerpt?: string };

// Mesmo cuidado do blog (lib/blog.ts): queda da API não pode virar "não existe" (o Next manteria um 404 no cache).
const apiMayBeOff = () => process.env.NEXT_PHASE === "phase-production-build" || process.env.NODE_ENV === "development";

export async function fetchPublicMaterial(slug: string): Promise<PublicMaterial | null> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/public/materials/${encodeURIComponent(slug)}`, { next: { revalidate: 60 } });
  } catch (error) {
    if (apiMayBeOff()) return null;
    throw new Error(`Não consegui buscar o material na API (${API_URL}). ${error instanceof Error ? error.message : String(error)}`);
  }
  if (res.status === 404) return null;
  if (!res.ok) {
    if (apiMayBeOff()) return null;
    throw new Error(`A API respondeu ${res.status} ao buscar o material.`);
  }
  return res.json();
}

// Textos da antiga tela de código. Desde 04/12/2026 ninguém digita código e /materiais não os usa mais; cada material
// tem os seus (gateTitle/gateText/buttonLabel, materialGateTexts). Ficam aqui porque a API ainda guarda e serve estes
// textos (GET /api/public/materials/settings).
export type MaterialSettings = { gateTitle: string; gateText: string; buttonLabel: string };
export const DEFAULT_MATERIAL_SETTINGS: MaterialSettings = {
  gateTitle: "Digite o código do seu material",
  gateText: "Coloque o código que apareceu no vídeo, no post ou na aula para abrir o material.",
  buttonLabel: "Acessar material",
};

export async function fetchMaterialSettings(): Promise<MaterialSettings> {
  try {
    const res = await fetch(`${API_URL}/api/public/materials/settings`, { next: { revalidate: 60 } });
    if (!res.ok) return DEFAULT_MATERIAL_SETTINGS;
    const s = (await res.json()) as Partial<MaterialSettings>;
    return {
      gateTitle: s.gateTitle || DEFAULT_MATERIAL_SETTINGS.gateTitle,
      gateText: s.gateText || DEFAULT_MATERIAL_SETTINGS.gateText,
      buttonLabel: s.buttonLabel || DEFAULT_MATERIAL_SETTINGS.buttonLabel,
    };
  } catch {
    return DEFAULT_MATERIAL_SETTINGS;
  }
}

export function fileSize(bytes: number): string {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}
