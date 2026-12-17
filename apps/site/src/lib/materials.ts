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

// Card público da galeria /materiais (GET /api/public/materials): só vitrine, sem corpo, arquivos, links nem códigos.
export type PublicMaterialCard = {
  title: string;
  slug: string;
  excerpt: string;
  coverImageUrl?: string | null;
  coverImagePos: number;
  coverTransparent?: boolean;
  requireForm: boolean;
  fileCount: number;
  publishedAt?: string | null;
};

// Mesmo cuidado do blog (lib/blog.ts): queda da API não pode virar "não existe" (o Next manteria um 404 no cache).
const apiMayBeOff = () => process.env.NEXT_PHASE === "phase-production-build" || process.env.NODE_ENV === "development";

export async function fetchPublicMaterials(): Promise<PublicMaterialCard[]> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/public/materials`, { next: { revalidate: 60 }, signal: AbortSignal.timeout(8000) });
  } catch (error) {
    if (apiMayBeOff()) return [];
    throw new Error(`Não consegui buscar a galeria de materiais na API (${API_URL}). ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!res.ok) {
    // Enquanto a API em produção ainda não recebeu a rota GET /api/public/materials (401/404), devolve lista vazia sem derrubar /materiais.
    if (res.status === 404 || res.status === 401 || apiMayBeOff()) return [];
    throw new Error(`A API respondeu ${res.status} ao buscar a galeria de materiais.`);
  }
  const data = await res.json();
  return Array.isArray(data) ? (data as PublicMaterialCard[]) : [];
}

export async function fetchPublicMaterial(slug: string): Promise<PublicMaterial | null> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/public/materials/${encodeURIComponent(slug)}`, { next: { revalidate: 60 }, signal: AbortSignal.timeout(8000) });
  } catch (error) {
    if (apiMayBeOff()) return getDevDemoMaterial(slug);
    throw new Error(`Não consegui buscar o material na API (${API_URL}). ${error instanceof Error ? error.message : String(error)}`);
  }
  if (res.status === 404) return process.env.NODE_ENV === "development" ? getDevDemoMaterial(slug) : null;
  if (!res.ok) {
    if (apiMayBeOff()) return getDevDemoMaterial(slug);
    throw new Error(`A API respondeu ${res.status} ao buscar o material.`);
  }
  return res.json();
}

// Exemplos exclusivos de desenvolvimento local (?demo=1 com API Go desligada). Nunca entram em produção.
const DEV_DEMO_MATERIALS: PublicMaterial[] = [
  {
    id: "demo-1",
    title: "Playbook de Governança e Comitê de IA para Operações",
    slug: "demo-playbook-governanca-ia",
    excerpt: "Roteiro prático com matriz de priorização de casos de uso, política interna de uso seguro e rituais mensais de acompanhamento.",
    coverImageUrl: "/advisory/comite-fdc.webp",
    coverImagePos: 45,
    coverTransparent: false,
    access: "FREE",
    gateTitle: "Receba o Playbook de Governança de IA",
    gateText: "Preencha seus dados corporativos para liberar a leitura completa e os 3 modelos editáveis.",
    buttonLabel: "Liberar playbook agora",
    files: [],
    links: [],
    noindex: true,
    publishedAt: "2026-12-15T14:00:00Z",
    updatedAt: "2026-12-15T14:00:00Z",
    requireForm: true,
    needsForm: true,
  },
  {
    id: "demo-2",
    title: "Calculadora de ROI para Agentes e Automações",
    slug: "demo-calculadora-roi-agentes",
    excerpt: "Planilha executiva e guia de medição para estimar horas poupadas, payback e ganho operacional antes de escalar um agente.",
    coverImageUrl: "/brand/icon-512.png",
    coverImagePos: 50,
    coverTransparent: true,
    access: "CODE",
    gateTitle: "Acesse a Calculadora de ROI de IA",
    gateText: "Informe seu nome, e-mail e WhatsApp para destravar a planilha e o guia passo a passo.",
    buttonLabel: "Destravar planilha",
    files: [],
    links: [],
    noindex: true,
    publishedAt: "2026-12-12T10:00:00Z",
    updatedAt: "2026-12-12T10:00:00Z",
    requireForm: true,
    needsForm: true,
    locked: true,
  },
  {
    id: "demo-3",
    title: "Guia AI Culture: Rituais de Adoção em Times Reais",
    slug: "demo-guia-ai-culture",
    excerpt: "Como sair de licenças paradas para uso diário com trilhas por área, campeões internos e métricas reais de adoção.",
    coverImageUrl: null,
    coverImagePos: 50,
    coverTransparent: false,
    access: "FREE",
    files: [],
    links: [],
    noindex: true,
    publishedAt: "2026-12-10T09:00:00Z",
    updatedAt: "2026-12-10T09:00:00Z",
    requireForm: true,
    needsForm: true,
  },
];

export function getDevDemoCards(): PublicMaterialCard[] {
  if (process.env.NODE_ENV !== "development") return [];
  return DEV_DEMO_MATERIALS.map((m, idx) => ({
    title: m.title,
    slug: m.slug,
    excerpt: m.excerpt,
    coverImageUrl: m.coverImageUrl,
    coverImagePos: m.coverImagePos,
    coverTransparent: m.coverTransparent,
    requireForm: true,
    fileCount: idx === 0 ? 3 : idx === 1 ? 2 : 1,
    publishedAt: m.publishedAt,
  }));
}

function getDevDemoMaterial(slug: string): PublicMaterial | null {
  if (process.env.NODE_ENV !== "development") return null;
  return DEV_DEMO_MATERIALS.find((m) => m.slug === slug) ?? null;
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
    const res = await fetch(`${API_URL}/api/public/materials/settings`, { next: { revalidate: 60 }, signal: AbortSignal.timeout(8000) });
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
