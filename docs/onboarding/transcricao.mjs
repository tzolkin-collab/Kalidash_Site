#!/usr/bin/env node
// Gera a transcrição pura de cada série do onboarding a partir do roteiro.md dela: só os parágrafos falados, na ordem
// das cenas, sem id, sem número de cena, sem bullet e sem tabela. O roteiro é a única fonte do texto.
//
//   node docs/onboarding/transcricao.mjs              reescreve transcricao.md de todas as séries
//   node docs/onboarding/transcricao.mjs crm          só a série da pasta crm/
//   node docs/onboarding/transcricao.mjs --seco       só lista cenas, caracteres e duração estimada (não grava nada)
//
// Rode depois de mudar qualquer bloco ```narracao``` de um roteiro, para a transcrição não ficar velha.

import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const seco = args.includes('--seco');
const alvos = args.filter((a) => !a.startsWith('--'));

// Narração em português, num ritmo calmo de tutorial: cerca de 2,5 palavras por segundo (o mesmo do gerar-audio.mjs).
const PALAVRAS_POR_SEGUNDO = 2.5;

const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.round(s % 60)).padStart(2, '0')}`;

function series() {
  return readdirSync(here)
    .filter((nome) => statSync(join(here, nome)).isDirectory())
    .filter((nome) => !alvos.length || alvos.includes(nome))
    .filter((nome) => {
      try { return statSync(join(here, nome, 'roteiro.md')).isFile(); } catch { return false; }
    })
    .sort();
}

// Lê o roteiro em ordem: cada módulo (## M3 · Nome) com as narrações que vêm depois dele, até o módulo seguinte.
function lerRoteiro(caminho) {
  const md = readFileSync(caminho, 'utf8').replace(/\r\n/g, '\n');
  const titulo = (md.match(/^#\s+(.+)$/m)?.[1] ?? 'Onboarding').replace(/:\s*roteiro dos vídeos$/i, '');
  const modulos = [];
  let atual = null;
  const re = /^##\s+(.+)$|```narracao id=([a-z0-9-]+)\n([\s\S]*?)```/gm;
  for (const m of md.matchAll(re)) {
    if (m[1] !== undefined) {
      // Só os módulos entram; "Produção" e outras seções de bastidor ficam de fora da transcrição.
      const nome = m[1].replace(/^[A-Z]+\d+\s*·\s*/, '').trim();
      atual = /^produ[çc][ãa]o$/i.test(nome) ? null : { nome, cenas: [] };
      if (atual) modulos.push(atual);
    } else if (atual) {
      atual.cenas.push({ id: m[2], texto: m[3].trim().replace(/\s+/g, ' ') });
    }
  }
  return { titulo, modulos };
}

let totalGeral = 0;
for (const pasta of series()) {
  const { titulo, modulos } = lerRoteiro(join(here, pasta, 'roteiro.md'));
  const cenas = modulos.flatMap((mo) => mo.cenas);
  const chars = cenas.reduce((n, c) => n + c.texto.length, 0);
  const segundos = cenas.reduce((n, c) => n + c.texto.split(/\s+/).filter(Boolean).length / PALAVRAS_POR_SEGUNDO, 0);
  totalGeral += chars;

  if (seco) {
    console.log(`${pasta.padEnd(10)} ${String(cenas.length).padStart(3)} cenas  ${String(chars).padStart(6)} caracteres  ~${mmss(segundos)}`);
    for (const mo of modulos) console.log(`   ${mo.nome} — ${mo.cenas.length} cena(s)`);
    continue;
  }

  // Transcrição pura: título, um subtítulo por módulo (sem número) e os parágrafos falados, um por cena.
  const linhas = [`# ${titulo}: transcrição`, ''];
  linhas.push('Transcrição da narração dos vídeos desta série, na ordem em que ela é falada.', '');
  for (const mo of modulos) {
    linhas.push(`## ${mo.nome}`, '');
    for (const c of mo.cenas) linhas.push(c.texto, '');
  }
  const saida = join(here, pasta, 'transcricao.md');
  writeFileSync(saida, `${linhas.join('\n').trimEnd()}\n`, 'utf8');
  console.log(`${pasta}: ${cenas.length} cenas, ${chars} caracteres, ~${mmss(segundos)} → ${pasta}/transcricao.md`);
}

if (seco) console.log(`total: ${totalGeral} caracteres de narração`);
