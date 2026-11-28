import { API_URL } from "./api";

// Espelha o struct Material do Go (apps/api/materials.go). Na rota pública os códigos nunca vêm, e um material por
// código ainda não liberado vem com locked = true, sem corpo, arquivos e links.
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
  access: "FREE" | "CODE";
  files: MaterialFile[];
  links: MaterialLink[];
  gateTitle: string;
  gateText: string;
  buttonLabel: string;
  seoTitle?: string | null;
  seoDescription?: string | null;
  noindex: boolean;
  publishedAt?: string | null;
  updatedAt: string;
  locked?: boolean;
};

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

export const DEFAULT_GATE_TITLE = "Digite o código do seu material";
export const DEFAULT_GATE_TEXT = "Coloque abaixo o código que apareceu no vídeo ou no post para liberar o material completo.";
export const DEFAULT_BUTTON = "Acessar material";

export function fileSize(bytes: number): string {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}
