// Tema claro/escuro escolhido na barra lateral. Fica neste navegador; sem escolha (ou sem armazenamento), claro.
const KEY = 'kalidash.theme.v1';

/** Fundo de cada tema (--bg-app em index.css): também é a cor da barra do sistema no app instalado. */
export const themeColor = (dark: boolean) => (dark ? '#111111' : '#ffffff');

export function loadDarkTheme(): boolean {
  try { return localStorage.getItem(KEY) === 'dark'; } catch { return false; }
}

export function saveDarkTheme(dark: boolean): void {
  try { localStorage.setItem(KEY, dark ? 'dark' : 'light'); } catch { /* navegador sem armazenamento: vale só até recarregar */ }
}
