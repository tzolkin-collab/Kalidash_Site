// Refaz as telas do painel que ilustram os capítulos da Documentação (public/documentacao/telas).
// Rode com o painel de demonstração no ar (.claude/launch.json, kalidash-admin-demo): node apps/admin/scripts/telas-docs.mjs [nome da tela]
// As imagens ficam em endereço público: a barra lateral (com o e-mail de quem está logado) fica de fora, e nome de
// gente de verdade vira nome fictício. Avisos de "sem servidor" da demonstração também saem.
import { createRequire } from 'node:module';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const site = createRequire(new URL('../../site/package.json', import.meta.url));
const { chromium } = site('@playwright/test');
const base = process.env.DOCS_BASE ?? 'http://localhost:5174';
const out = (name) => fileURLToPath(new URL(`../public/documentacao/telas/${name}`, import.meta.url));

const SCREENS = {
  leads: '/leads',
  oportunidades: '/oportunidades',
  pessoas: '/pessoas-empresas',
  pipelines: '/oportunidades/pipelines',
  automacoes: '/automacoes',
  formularios: '/formularios',
};

const FICTIONAL = [['Cesar Germano', 'Ana Souza'], ['Iago Braz', 'Pedro Lima'], ['Carol', 'Bianca']];

const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
const context = await browser.newContext({ viewport: { width: 1360, height: 780 }, deviceScaleFactor: 1.5, serviceWorkers: 'block' });
await context.addInitScript(() => localStorage.setItem('kalidash.theme.v1', 'light'));
const only = process.argv.slice(2);
await Promise.all(Object.entries(SCREENS).filter(([name]) => !only.length || only.includes(name)).map(async ([name, route]) => {
  const page = await context.newPage();
  await page.goto(`${base}/#${route}`);
  await page.waitForTimeout(6000);
  await page.addStyleTag({ content: '[class*=toast],[class*=notif-pop]{display:none!important}' });
  await page.evaluate((names) => {
    for (const row of document.querySelectorAll('tr')) if (/tzolkin/i.test(row.textContent)) row.remove();
    for (const el of document.querySelectorAll('main *, .main *')) {
      if (/^(Não consegui|Não foi possível|Sem a API conectada)/.test(el.textContent.trim()) && el.textContent.length < 260) el.remove();
      else if (el.textContent.trim() === 'Sem conexão') el.remove();
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) for (const [from, to] of names) walker.currentNode.data = walker.currentNode.data.replaceAll(from, to);
  }, FICTIONAL);
  const side = await page.evaluate(() => Math.round(document.querySelector('aside, .sidebar')?.getBoundingClientRect().right ?? 0));
  const png = out(`${name}.png`);
  await page.screenshot({ path: png, clip: { x: side, y: 0, width: 1360 - side, height: 694 } });
  // O próprio navegador converte para webp: não precisa de outra dependência.
  const webp = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
    canvas.getContext('2d').drawImage(img, 0, 0);
    return canvas.toDataURL('image/webp', 0.86).split(',')[1];
  }, `data:image/png;base64,${(await readFile(png)).toString('base64')}`);
  await writeFile(out(`${name}.webp`), Buffer.from(webp, 'base64'));
  await unlink(png);
  console.log(name, side);
  await page.close();
}));
await browser.close();
