// Proporções e guias do editor de imagem (ImageEditor) por lugar do site.

export type CropPreset = { value: string; label: string };
/** Faixa tracejada dentro do quadro: o pedaço que outro lugar do site mostra (ex.: 21:9 no artigo). */
export type CropGuide = { aspect: number; label: string };

/**
 * Capa de artigo e de material. O arquivo sai em 16:9 (lista do blog, e-mail, cartões); o site ainda recorta pelo
 * object-position 21:9 no artigo no computador e 4:3 no celular (article.module.css, .page .cover) — por isso as guias.
 */
export const COVER_PRESETS: CropPreset[] = [{ value: '16:9', label: 'Capa 16:9' }];
export const COVER_GUIDES: CropGuide[] = [
  { aspect: 21 / 9, label: 'Artigo no computador' },
  { aspect: 4 / 3, label: 'Celular' },
];
/** Largura abaixo da qual a capa fica borrada no artigo (a coluna passa de 1100 px no computador). */
export const COVER_MIN_WIDTH = 1200;

/** Foto no meio do texto: o site mostra inteira (height: auto), então qualquer proporção vale. */
export const BODY_PRESETS: CropPreset[] = [
  { value: 'original', label: 'Original' },
  { value: '16:9', label: '16:9' },
  { value: '4:3', label: '4:3' },
  { value: '1:1', label: 'Quadrada' },
  { value: '3:4', label: 'Em pé 3:4' },
];
