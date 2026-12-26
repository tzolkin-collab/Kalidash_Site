// Medidas da tela que o CSS sozinho não acerta no celular.
// --apph: altura real da janela. No app instalado no iPhone, 100dvh vem curto e sobra uma faixa embaixo.
// --vvh e .kb-open: área que sobra com o teclado aberto, para a barra de baixo sair e o campo não ficar escondido.
const KEYBOARD_MIN = 120;

/** Diferença entre a janela e a área visível que só o teclado explica (o zoom de pinça também encolhe a área). */
export const isKeyboardOpen = (windowHeight: number, visibleHeight: number, scale: number) => windowHeight - visibleHeight * scale > KEYBOARD_MIN;

export function initViewport(): void {
  const vv = window.visualViewport;
  const root = document.documentElement;
  const fit = () => {
    root.style.setProperty('--apph', `${window.innerHeight}px`);
    if (!vv) return;
    root.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
    root.classList.toggle('kb-open', isKeyboardOpen(window.innerHeight, vv.height, vv.scale));
  };
  fit();
  window.addEventListener('resize', fit);
  vv?.addEventListener('resize', fit);
}
