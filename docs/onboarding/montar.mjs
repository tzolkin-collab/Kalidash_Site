#!/usr/bin/env node
// Monta o vídeo de cada módulo de uma série do onboarding: junta a captura de tela (capturas/<id>.mp4, sem áudio) com
// a narração (audio/<id>.mp3), cena a cena, na ordem do roteiro, e salva um MP4 por módulo em montagem/.
//
//   node docs/onboarding/montar.mjs crm            monta todos os módulos que tiverem vídeo e áudio
//   node docs/onboarding/montar.mjs crm c0         só o módulo C0
//   node docs/onboarding/montar.mjs crm --seco     só lista o que entraria, sem gerar nada
//
// A voz manda no tempo: se a captura é mais curta que a narração, o vídeo é desacelerado até 1,3× e o resto fica no
// último quadro congelado; se é mais longa, ela é cortada no fim. Precisa de ffmpeg e ffprobe no PATH.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const seco = args.includes('--seco');
const [serie, moduloArg] = args.filter((a) => !a.startsWith('--'));
if (!serie) throw new Error('diga a série: node docs/onboarding/montar.mjs crm [c0] [--seco]');

const PASTA = join(here, serie);
const CAPTURAS = join(PASTA, 'capturas');
const AUDIO = join(PASTA, 'audio');
const SAIDA = join(PASTA, 'montagem');

// Até onde dá para desacelerar a captura sem parecer travada; o que faltar vira último quadro congelado.
const LENTIDAO_MAXIMA = 1.3;
// Respiro no fim de cada cena, para a montagem não emendar duas falas.
const RESPIRO = 0.25;

const dur = (arquivo) =>
  Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', arquivo], { encoding: 'utf8' }).trim());

function cenas() {
  const md = readFileSync(join(PASTA, 'roteiro.md'), 'utf8').replace(/\r\n/g, '\n');
  return [...md.matchAll(/```narracao id=([a-z0-9-]+)\n/g)]
    .map((m) => m[1])
    .filter((id) => !moduloArg || id.split('-')[0] === moduloArg)
    .map((id) => ({ id, modulo: id.split('-')[0], video: join(CAPTURAS, `${id}.mp4`), audio: join(AUDIO, `${id}.mp3`) }))
    .filter((c) => existsSync(c.video) && existsSync(c.audio));
}

const porModulo = new Map();
for (const c of cenas()) porModulo.set(c.modulo, [...(porModulo.get(c.modulo) ?? []), c]);
if (!porModulo.size) throw new Error(`nenhuma cena de ${serie} tem captura e áudio ao mesmo tempo`);

for (const [modulo, lista] of porModulo) {
  const total = lista.reduce((n, c) => n + dur(c.audio) + RESPIRO, 0);
  console.log(`${serie}/${modulo}: ${lista.length} cena(s), ~${Math.round(total)}s — ${lista.map((c) => c.id).join(' ')}`);
  if (seco) continue;

  const tmp = join(SAIDA, `.tmp-${modulo}`);
  mkdirSync(tmp, { recursive: true });
  const partes = [];
  for (const c of lista) {
    const a = dur(c.audio) + RESPIRO;
    const v = dur(c.video);
    const fator = Math.min(a / v, LENTIDAO_MAXIMA); // > 1 desacelera
    const parte = join(tmp, `${c.id}.mp4`);
    // setpts estica a captura até o limite; tpad segura o último quadro no que faltar; o áudio define o fim.
    const filtro = `[0:v]setpts=${fator.toFixed(4)}*PTS,tpad=stop_mode=clone:stop_duration=${Math.max(0, a - v * fator).toFixed(3)},scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:-1:-1,fps=30,format=yuv420p[v];[1:a]apad=pad_dur=${RESPIRO}[a]`;
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', c.video, '-i', c.audio, '-filter_complex', filtro,
      '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-c:a', 'aac', '-b:a', '160k',
      '-t', a.toFixed(3), parte], { stdio: 'inherit' });
    partes.push(parte);
    console.log(`  ${c.id}: captura ${v.toFixed(1)}s + narração ${(a - RESPIRO).toFixed(1)}s → ${a.toFixed(1)}s`);
  }

  const lista_txt = join(tmp, 'lista.txt');
  writeFileSync(lista_txt, partes.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'), 'utf8');
  const final = join(SAIDA, `onboarding-${serie}-${modulo}.mp4`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', lista_txt, '-c', 'copy', final], { stdio: 'inherit' });
  rmSync(tmp, { recursive: true, force: true });
  console.log(`  → ${serie}/montagem/onboarding-${serie}-${modulo}.mp4 (${dur(final).toFixed(1)}s)`);
}
