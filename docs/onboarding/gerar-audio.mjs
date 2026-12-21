#!/usr/bin/env node
// Gera a narração de uma série do onboarding no ElevenLabs: um MP3 por cena, a partir dos blocos ```narracao id=...```
// do roteiro.md da série. O roteiro é a única fonte do texto; este script só lê, ajusta a pronúncia e chama a API.
// A série é a pasta ao lado deste arquivo (materiais, crm, metricas, conteudo, conexoes) e o áudio sai em <série>/audio/.
//
//   node docs/onboarding/gerar-audio.mjs crm --seco                 lista cenas, caracteres e duração (sem API)
//   node --env-file=.env docs/onboarding/gerar-audio.mjs crm         gera o que falta em crm/audio/
//   ... --so c3          só as cenas que começam por "c3" (o módulo 3); --so c3-02 só uma
//   ... --refazer        gera de novo mesmo que o MP3 já exista
//   ... --texto          só grava audio/narracao.txt com o texto falado de cada cena, para gerar à mão (sem API)
//
// Variáveis: ELEVENLABS_API_KEY e ELEVENLABS_VOICE_ID (obrigatórias para gerar), ELEVENLABS_MODEL (padrão
// eleven_multilingual_v2). Ficam no .env da raiz, nunca no git.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

// Palavras que a voz lê errado: a chave é como está no roteiro, o valor é como deve soar. Teste com --so <cena>.
const PRONUNCIA = {
  SEO: 'ésse-ê-ó',
  CRM: 'cê-érre-ême',
  PDF: 'pê-dê-éfe',
  PNG: 'pê-ene-gê',
  CPF: 'cê-pê-éfe',
  CNPJ: 'cê-ene-pê-jota',
  LGPD: 'éle-gê-pê-dê',
  GA4: 'gê-a quatro',
  UTM: 'u-tê-ême',
};

// Narração em português, num ritmo calmo de tutorial: cerca de 2,5 palavras por segundo.
const PALAVRAS_POR_SEGUNDO = 2.5;

const args = process.argv.slice(2);
const seco = args.includes('--seco');
const texto = args.includes('--texto');
const refazer = args.includes('--refazer');
const soIdx = args.indexOf('--so');
const so = soIdx >= 0 ? (args[soIdx + 1] || '').trim() : '';

// A série é o único argumento solto (o valor depois de --so não conta).
const serie = args.filter((a, i) => !a.startsWith('--') && i !== (soIdx >= 0 ? soIdx + 1 : -1))[0] ?? '';
if (!serie) {
  const pastas = readdirSync(here).filter((n) => existsSync(join(here, n, 'roteiro.md'))).sort();
  throw new Error(`diga a série: ${pastas.join(', ')} (ex.: node docs/onboarding/gerar-audio.mjs ${pastas[0] ?? 'crm'} --seco)`);
}
const ROTEIRO = join(here, serie, 'roteiro.md');
const SAIDA = join(here, serie, 'audio');
if (!existsSync(ROTEIRO)) throw new Error(`não achei ${serie}/roteiro.md`);

function lerCenas() {
  const md = readFileSync(ROTEIRO, 'utf8').replace(/\r\n/g, '\n');
  const cenas = [];
  const vistos = new Set();
  for (const m of md.matchAll(/```narracao id=([a-z0-9-]+)\n([\s\S]*?)```/g)) {
    const id = m[1];
    if (vistos.has(id)) throw new Error(`id repetido no roteiro: ${id}`);
    vistos.add(id);
    cenas.push({ id, modulo: id.split('-')[0], texto: m[2].trim().replace(/\s+/g, ' ') });
  }
  if (!cenas.length) throw new Error('nenhum bloco ```narracao id=...``` no roteiro.md');
  return cenas;
}

function falado(texto) {
  let t = texto;
  for (const [de, para] of Object.entries(PRONUNCIA)) t = t.replace(new RegExp(`\\b${de}\\b`, 'g'), para);
  return t;
}

const duracao = (texto) => texto.split(/\s+/).filter(Boolean).length / PALAVRAS_POR_SEGUNDO;
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

async function gerar(cena, anterior, proxima, chave, voz, modelo) {
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voz)}?output_format=mp3_44100_128`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'xi-api-key': chave, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({
      text: falado(cena.texto),
      model_id: modelo,
      // Texto vizinho do mesmo módulo: a entonação continua de uma cena para a outra, sem soar como frases soltas.
      previous_text: anterior ? falado(anterior.texto) : undefined,
      next_text: proxima ? falado(proxima.texto) : undefined,
      voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0, use_speaker_boost: true },
    }),
  });
  if (!res.ok) {
    const corpo = await res.text().catch(() => '');
    throw new Error(`ElevenLabs respondeu ${res.status} na cena ${cena.id}: ${corpo.slice(0, 300)}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function main() {
  const todas = lerCenas();
  const escolhidas = todas.filter((c) => !so || c.id === so || c.modulo === so);
  if (!escolhidas.length) throw new Error(`nenhuma cena com "${so}"`);

  if (texto) {
    // Para gerar à mão no site do ElevenLabs: o texto falado (já com a PRONUNCIA) de cada cena. Sai tudo junto, para
    // ler de uma vez, e também um arquivo por cena em texto/, para colar uma cena de cada vez sem precisar recortar.
    mkdirSync(SAIDA, { recursive: true });
    const arquivo = join(SAIDA, 'narracao.txt');
    writeFileSync(arquivo, escolhidas.map((c) => `${c.id}\n${falado(c.texto)}\n`).join('\n'), 'utf8');
    const porCena = join(SAIDA, 'texto');
    mkdirSync(porCena, { recursive: true });
    for (const c of escolhidas) writeFileSync(join(porCena, `${c.id}.txt`), `${falado(c.texto)}\n`, 'utf8');
    // Para colar de uma vez no ElevenLabs: só os parágrafos, um por cena, sem id nem título. O ElevenLabs separa
    // sozinho por parágrafo, então cada bloco vira um áudio, na ordem das cenas.
    const colar = join(SAIDA, 'colar.txt');
    writeFileSync(colar, `${escolhidas.map((c) => falado(c.texto)).join('\n\n')}\n`, 'utf8');
    console.log(`${escolhidas.length} cenas → ${serie}/audio/colar.txt (colar tudo), narracao.txt (com os ids) e texto/<id>.txt`);
    return;
  }

  if (seco) {
    let totalChars = 0;
    let totalSeg = 0;
    const porModulo = new Map();
    for (const c of escolhidas) {
      const s = duracao(c.texto);
      totalChars += falado(c.texto).length;
      totalSeg += s;
      porModulo.set(c.modulo, (porModulo.get(c.modulo) ?? 0) + s);
      console.log(`${c.id.padEnd(7)} ${String(falado(c.texto).length).padStart(4)} caracteres  ~${mmss(s)}`);
    }
    console.log('\nPor módulo:');
    for (const [mod, s] of porModulo) console.log(`  ${mod.padEnd(4)} ~${mmss(s)}`);
    console.log(`\n${escolhidas.length} cenas, ${totalChars} caracteres, ~${mmss(totalSeg)} de narração.`);
    return;
  }

  const chave = process.env.ELEVENLABS_API_KEY;
  const voz = process.env.ELEVENLABS_VOICE_ID;
  const modelo = process.env.ELEVENLABS_MODEL || 'eleven_multilingual_v2';
  if (!chave || !voz) {
    throw new Error('faltam ELEVENLABS_API_KEY e/ou ELEVENLABS_VOICE_ID no ambiente (rode com node --env-file=.env ...)');
  }
  mkdirSync(SAIDA, { recursive: true });

  for (const cena of escolhidas) {
    const arquivo = join(SAIDA, `${cena.id}.mp3`);
    if (existsSync(arquivo) && !refazer) {
      console.log(`${cena.id}: já existe, pulei (use --refazer)`);
      continue;
    }
    const i = todas.indexOf(cena);
    const anterior = todas[i - 1]?.modulo === cena.modulo ? todas[i - 1] : null;
    const proxima = todas[i + 1]?.modulo === cena.modulo ? todas[i + 1] : null;
    const mp3 = await gerar(cena, anterior, proxima, chave, voz, modelo);
    writeFileSync(arquivo, mp3);
    console.log(`${cena.id}: ${(mp3.length / 1024).toFixed(0)} KB → audio/${cena.id}.mp3`);
  }
}

main().catch((e) => {
  console.error(`erro: ${e.message}`);
  process.exit(1);
});
