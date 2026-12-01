import type { Article, BlogCategory } from '../../../shared/domain';
import { apiFetch } from '../../../shared/api/http';
import { pushErro } from '../../../shared/lib/notify';
import { checkUploadFile } from '../../../shared/lib/uploadCheck';
import { prepareImageForUpload } from '../../../shared/lib/imageFile';

// Cliente do blog real (Go + MySQL) — substitui o mocks/posts.ts. Sem Sanity.

const BASE = '/api/blog/articles';

export async function listArticles(): Promise<Article[]> {
  const res = await apiFetch(BASE, { credentials: 'include' });
  if (!res.ok) throw new Error(`Não foi possível listar os artigos (${res.status}).`);
  return res.json();
}

export type ArticleInput = Omit<Article, 'id' | 'createdAt' | 'updatedAt' | 'publishedAt' | 'updatedBy' | 'contentUpdatedAt'> & { id?: string };

export async function createArticle(input: ArticleInput): Promise<Article> {
  const res = await apiFetch(BASE, {
    method: 'POST',
    credentials: 'include',
    json: input,
  });
  if (!res.ok) throw new Error(await res.text() || `Não foi possível criar o artigo (${res.status}).`);
  return res.json();
}

export async function updateArticle(id: string, input: ArticleInput): Promise<Article> {
  const res = await apiFetch(BASE, {
    method: 'PUT',
    credentials: 'include',
    json: { ...input, id },
  });
  if (!res.ok) throw new Error(await res.text() || `Não foi possível salvar o artigo (${res.status}).`);
  return res.json();
}

export async function deleteArticle(id: string): Promise<void> {
  const res = await apiFetch(`${BASE}?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) throw new Error(await res.text() || `Não foi possível excluir o artigo (${res.status}).`);
}

export type SlugAvailability = {
  available: boolean;
  slug: string;
  reason?: 'taken' | 'reserved' | 'empty' | string;
};

/** Verifica se um slug é válido, não reservado e se não colide com outros artigos. */
export async function checkSlugAvailable(slug: string, exceptId?: string): Promise<SlugAvailability> {
  const params = new URLSearchParams();
  params.set('slug', slug);
  if (exceptId) params.set('exceptId', exceptId);
  const res = await apiFetch(`/api/blog/slug-available?${params.toString()}`, {
    credentials: 'include',
  });
  if (!res.ok) throw new Error(`Não foi possível verificar a disponibilidade do slug (${res.status}).`);
  return res.json();
}

/**
 * Sobe a imagem pro R2 e devolve a URL pública. Antes o navegador reduz a foto grande e converte o formato que
 * souber abrir (imageFile.ts); a API ainda redimensiona e comprime.
 */
export async function uploadImage(file: File): Promise<string> {
  return uploadPreparedImage(await prepareImageForUpload(file));
}

/** Sobe um arquivo que já saiu pronto do editor de imagem (sem abrir e reduzir de novo). */
export async function uploadPreparedImage(file: File): Promise<string> {
  const problem = checkUploadFile(file);
  if (problem) throw new Error(problem);
  const form = new FormData();
  form.append('file', file);
  const res = await apiFetch(`/api/blog/upload`, {
    method: 'POST',
    credentials: 'include',
    body: form,
  });
  if (!res.ok) throw new Error(await res.text() || `Não foi possível subir a imagem (${res.status}).`);
  const data = await res.json();
  return data.url as string;
}

/** Igual a uploadImage, mas avisa na caixa de notificações quando falha (para quem não mostra o erro sozinho, como o BlockNote). */
export async function uploadImageNotifying(file: File): Promise<string> {
  try {
    return await uploadImage(file);
  } catch (e) {
    pushErro('Não consegui subir a imagem', e instanceof Error ? e.message : 'Erro desconhecido.');
    throw e;
  }
}

export type BlogSettings = {
  preTitle: string;
  titlePrefix: string;
  titleSpan: string;
  description: string;
};

export async function getBlogSettings(): Promise<BlogSettings> {
  const res = await apiFetch(`/api/blog/settings`, { credentials: 'include' });
  if (!res.ok) throw new Error(`Não foi possível carregar as configurações do blog (${res.status}).`);
  return res.json();
}

export async function updateBlogSettings(settings: BlogSettings): Promise<BlogSettings> {
  const res = await apiFetch(`/api/blog/settings`, {
    method: 'PUT',
    credentials: 'include',
    json: settings,
  });
  if (!res.ok) throw new Error(await res.text() || `Não foi possível salvar as configurações do blog (${res.status}).`);
  return res.json();
}

const CATEGORIES_BASE = '/api/blog/categories';

export type BlogCategoryInput = {
  id?: string;
  name: string;
  slug?: string;
  description?: string;
  sortOrder?: number;
  hidden?: boolean;
  seoTitle?: string;
  seoDescription?: string;
};

export async function listBlogCategories(): Promise<BlogCategory[]> {
  const res = await apiFetch(CATEGORIES_BASE, { credentials: 'include' });
  if (!res.ok) throw new Error(`Não foi possível carregar as categorias (${res.status}).`);
  return res.json();
}

export async function createBlogCategory(input: BlogCategoryInput): Promise<BlogCategory> {
  const res = await apiFetch(CATEGORIES_BASE, {
    method: 'POST',
    credentials: 'include',
    json: input,
  });
  if (!res.ok) throw new Error((await res.text()) || `Não foi possível criar a categoria (${res.status}).`);
  return res.json();
}

export async function updateBlogCategory(id: string, input: BlogCategoryInput): Promise<BlogCategory> {
  const res = await apiFetch(CATEGORIES_BASE, {
    method: 'PUT',
    credentials: 'include',
    json: { ...input, id },
  });
  if (!res.ok) throw new Error((await res.text()) || `Não foi possível salvar a categoria (${res.status}).`);
  return res.json();
}

export async function reorderBlogCategories(order: string[]): Promise<void> {
  const res = await apiFetch(CATEGORIES_BASE, {
    method: 'PUT',
    credentials: 'include',
    json: { order },
  });
  if (!res.ok) throw new Error((await res.text()) || `Não foi possível reordenar as categorias (${res.status}).`);
}

export async function deleteBlogCategory(id: string): Promise<void> {
  const res = await apiFetch(`${CATEGORIES_BASE}?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  if (!res.ok) throw new Error((await res.text()) || `Não foi possível excluir a categoria (${res.status}).`);
}
