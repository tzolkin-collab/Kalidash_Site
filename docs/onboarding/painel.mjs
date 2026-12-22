#!/usr/bin/env node
// Interface local para revisar, copiar para o ElevenLabs e salvar os MP3s do onboarding.
// Uso: node docs/onboarding/painel.mjs  (porta padrao 5178, ou PORT=xxxx)

import { execFile } from 'node:child_process';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 5178);

const SERIES_ORDER = ['crm', 'materiais', 'metricas', 'conteudo', 'conexoes'];
const SERIES_LABELS = {
  crm: 'CRM',
  materiais: 'Materiais',
  metricas: 'Métricas',
  conteudo: 'Conteúdo',
  conexoes: 'Conexões',
};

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

const PALAVRAS_POR_SEGUNDO = 2.5;

function aplicarPronuncia(texto) {
  let t = texto;
  for (const [de, para] of Object.entries(PRONUNCIA)) {
    t = t.replace(new RegExp(`\\b${de}\\b`, 'g'), para);
  }
  return t;
}

function listarSeries() {
  const dirs = readdirSync(here).filter((n) => existsSync(join(here, n, 'roteiro.md')));
  dirs.sort((a, b) => {
    const ia = SERIES_ORDER.indexOf(a);
    const ib = SERIES_ORDER.indexOf(b);
    if (ia >= 0 && ib >= 0) return ia - ib;
    if (ia >= 0) return -1;
    if (ib >= 0) return 1;
    return a.localeCompare(b);
  });
  return dirs;
}

function parseRoteiro(serie) {
  const roteiroPath = join(here, serie, 'roteiro.md');
  if (!existsSync(roteiroPath)) return null;
  const md = readFileSync(roteiroPath, 'utf8').replace(/\r\n/g, '\n');

  const lines = md.split('\n');
  const modulos = [];
  const modulosMap = new Map();
  let currentMod = { id: 'geral', title: 'Geral' };
  let currentSceneTitle = '';
  let currentHints = [];

  const scenes = [];
  let inNarracao = false;
  let narracaoId = '';
  let narracaoBuf = [];

  for (const line of lines) {
    if (inNarracao) {
      if (line.trim() === '```') {
        const rawText = narracaoBuf.join('\n').trim().replace(/\s+/g, ' ');
        const modKey = narracaoId.split('-')[0];
        if (!modulosMap.has(modKey)) {
          const modObj = {
            id: modKey,
            title: currentMod.title || modKey.toUpperCase(),
          };
          modulosMap.set(modKey, modObj);
          modulos.push(modObj);
        }
        const txtPath = join(here, serie, 'audio', 'texto', `${narracaoId}.txt`);
        const defaultSpoken = aplicarPronuncia(rawText);
        const spokenText = existsSync(txtPath)
          ? readFileSync(txtPath, 'utf8').trim()
          : defaultSpoken;

        const mp4Path = join(here, serie, 'capturas', `${narracaoId}.mp4`);
        const mp3Path = join(here, serie, 'audio', `${narracaoId}.mp3`);
        const hasVideo = existsSync(mp4Path);
        const hasAudio = existsSync(mp3Path);
        const audioSize = hasAudio ? statSync(mp3Path).size : 0;
        const audioMtime = hasAudio ? Math.floor(statSync(mp3Path).mtimeMs) : 0;

        const words = rawText.split(/\s+/).filter(Boolean).length;
        const durationSec = Math.max(1, Math.round(words / PALAVRAS_POR_SEGUNDO));

        scenes.push({
          id: narracaoId,
          modulo: modKey,
          moduloTitle: modulosMap.get(modKey).title,
          title: currentSceneTitle || narracaoId,
          hints: currentHints,
          rawText,
          defaultSpoken,
          text: spokenText,
          customized: spokenText !== defaultSpoken,
          chars: spokenText.length,
          durationSec,
          hasVideo,
          hasAudio,
          audioSize,
          audioMtime,
        });

        inNarracao = false;
        narracaoId = '';
        narracaoBuf = [];
        currentHints = [];
      } else {
        narracaoBuf.push(line);
      }
      continue;
    }

    const modMatch = line.match(/^##\s+(.+)$/);
    if (modMatch) {
      currentMod = { title: modMatch[1].trim() };
      continue;
    }

    const sceneMatch = line.match(/^###\s+([a-z0-9-]+)\s*(?:·|-|—)?\s*(.*)$/i);
    if (sceneMatch) {
      currentSceneTitle = (sceneMatch[2] || '').trim();
      currentHints = [];
      continue;
    }

    const hintMatch = line.match(/^-\s+\*\*(Tela|Ação|Na tela):\*\*\s*(.+)$/);
    if (hintMatch) {
      currentHints.push({ label: hintMatch[1], value: hintMatch[2].trim() });
      continue;
    }

    const narStart = line.match(/^```narracao\s+id=([a-z0-9-]+)\s*$/);
    if (narStart) {
      inNarracao = true;
      narracaoId = narStart[1];
      narracaoBuf = [];
    }
  }

  return {
    id: serie,
    label: SERIES_LABELS[serie] || serie,
    modulos,
    scenes,
  };
}

function getSeriesSummary() {
  return listarSeries().map((serie) => {
    const data = parseRoteiro(serie);
    const totalChars = data.scenes.reduce((acc, s) => acc + s.chars, 0);
    const totalSec = data.scenes.reduce((acc, s) => acc + s.durationSec, 0);
    const videosCount = data.scenes.filter((s) => s.hasVideo).length;
    const audiosCount = data.scenes.filter((s) => s.hasAudio).length;
    return {
      id: serie,
      label: data.label,
      scenesCount: data.scenes.length,
      videosCount,
      audiosCount,
      totalChars,
      totalSec,
    };
  });
}

function regenerarNarracaoTxt(serie) {
  const data = parseRoteiro(serie);
  if (!data) return;
  const audioDir = join(here, serie, 'audio');
  mkdirSync(audioDir, { recursive: true });
  const content = data.scenes.map((c) => `${c.id}\n${c.text}\n`).join('\n');
  writeFileSync(join(audioDir, 'narracao.txt'), content, 'utf8');
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req, maxBytes = 50 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Arquivo grande demais'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function streamMedia(req, res, filePath, contentType) {
  if (!existsSync(filePath)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const stat = statSync(filePath);
  const size = stat.size;
  const range = req.headers.range;
  if (range) {
    const match = range.match(/bytes=(\d*)-(\d*)/);
    const start = match && match[1] ? Number(match[1]) : 0;
    const end = match && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
    if (start >= size || start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` });
      res.end();
      return;
    }
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      'Content-Type': contentType,
      'Cache-Control': 'no-store',
    });
    createReadStream(filePath, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, {
    'Content-Length': size,
    'Accept-Ranges': 'bytes',
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
  });
  createReadStream(filePath).pipe(res);
}

function setWindowsClipboard(text) {
  return new Promise((resolve, reject) => {
    const b64 = Buffer.from(text, 'utf8').toString('base64');
    const ps = `[System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('${b64}')) | Set-Clipboard`;
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', ps],
      { timeout: 5000 },
      (err) => {
        if (err) reject(err);
        else resolve();
      },
    );
  });
}

const HTML = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Onboarding Kalidash · Painel ElevenLabs</title>
<style>
  :root {
    --bg: #0d1016;
    --panel: #151922;
    --panel-2: #1c222e;
    --border: #262e3d;
    --border-hi: #3a465e;
    --text: #eef2f8;
    --muted: #8f9bb0;
    --accent: #6366f1;
    --accent-hi: #818cf8;
    --green: #10b981;
    --green-bg: rgba(16, 185, 129, 0.14);
    --blue-bg: rgba(99, 102, 241, 0.16);
    --amber: #f59e0b;
    --amber-bg: rgba(245, 158, 11, 0.14);
    --red: #ef4444;
    --radius: 12px;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0; height: 100%;
    background: var(--bg); color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
    font-size: 14px; line-height: 1.5;
  }
  button {
    font: inherit; color: inherit; cursor: pointer; border: 1px solid var(--border);
    background: var(--panel-2); border-radius: 8px; padding: 7px 12px;
    transition: background .12s, border-color .12s, transform .06s;
    display: inline-flex; align-items: center; gap: 6px; white-space: nowrap;
  }
  button:hover { background: #252d3d; border-color: var(--border-hi); }
  button:active { transform: scale(0.98); }
  button.primary {
    background: var(--accent); border-color: var(--accent); color: #fff; font-weight: 600;
  }
  button.primary:hover { background: #5255e8; border-color: #5255e8; }
  button.copied {
    background: var(--green) !important; border-color: var(--green) !important; color: #052e16 !important; font-weight: 700;
  }
  button.ghost { background: transparent; border-color: transparent; color: var(--muted); }
  button.ghost:hover { background: var(--panel-2); color: var(--text); }
  button.sm { padding: 5px 10px; font-size: 12.5px; }
  button.lg { padding: 11px 18px; font-size: 15px; border-radius: 10px; }

  .app { display: flex; flex-direction: column; height: 100vh; overflow: hidden; }

  /* Topbar */
  .topbar {
    display: flex; flex-wrap: wrap; align-items: center; gap: 10px;
    padding: 10px 16px; background: var(--panel); border-bottom: 1px solid var(--border);
    flex-shrink: 0;
  }
  .brand { font-weight: 700; font-size: 15px; letter-spacing: -0.01em; margin-right: 4px; }
  .series-tabs { display: flex; gap: 6px; flex-wrap: wrap; }
  .series-tab {
    padding: 6px 11px; border-radius: 999px; font-size: 13px;
    background: transparent; border: 1px solid var(--border); color: var(--muted);
  }
  .series-tab.active {
    background: var(--blue-bg); border-color: var(--accent); color: #fff; font-weight: 600;
  }
  .series-tab .cnt { opacity: 0.75; font-size: 11.5px; }
  .spacer { flex: 1; }
  .controls { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .search {
    background: var(--bg); border: 1px solid var(--border); color: var(--text);
    border-radius: 8px; padding: 6px 10px; width: 190px; font: inherit; font-size: 13px;
  }
  .search:focus { outline: none; border-color: var(--accent); }
  .seg { display: inline-flex; background: var(--bg); border: 1px solid var(--border); border-radius: 8px; padding: 2px; }
  .seg button { border: none; background: transparent; padding: 4px 10px; font-size: 12.5px; color: var(--muted); border-radius: 6px; }
  .seg button.active { background: var(--panel-2); color: var(--text); font-weight: 600; }

  /* Progress strip */
  .progress-bar-wrap {
    display: flex; align-items: center; gap: 14px; padding: 7px 16px;
    background: #11151d; border-bottom: 1px solid var(--border); font-size: 12.5px; color: var(--muted);
    flex-shrink: 0; flex-wrap: wrap;
  }
  .pbar { flex: 1; min-width: 120px; max-width: 260px; height: 6px; background: var(--panel-2); border-radius: 99px; overflow: hidden; }
  .pbar > i { display: block; height: 100%; background: var(--green); transition: width .2s; }
  .filter-pills { display: flex; gap: 5px; }
  .pill { padding: 3px 9px; border-radius: 99px; font-size: 12px; border: 1px solid var(--border); background: transparent; color: var(--muted); }
  .pill.active { background: var(--panel-2); border-color: var(--border-hi); color: var(--text); font-weight: 600; }

  /* Body */
  .body { display: flex; flex: 1; min-height: 0; overflow: hidden; }

  /* Sidebar */
  .sidebar {
    width: 260px; flex-shrink: 0; background: var(--panel); border-right: 1px solid var(--border);
    display: flex; flex-direction: column; overflow: hidden;
  }
  .sidebar-list { flex: 1; overflow-y: auto; padding: 10px 8px; }
  .mod-btn {
    width: 100%; text-align: left; justify-content: space-between;
    padding: 8px 10px; margin-bottom: 4px; background: transparent; border: 1px solid transparent;
    border-radius: 8px; color: var(--muted); font-size: 13px;
  }
  .mod-btn:hover { background: var(--panel-2); color: var(--text); }
  .mod-btn.active { background: var(--blue-bg); border-color: rgba(99,102,241,0.4); color: var(--text); font-weight: 600; }
  .mod-btn .m-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .mod-btn .m-badge { font-size: 11px; padding: 1px 6px; border-radius: 99px; background: var(--panel-2); color: var(--muted); flex-shrink: 0; }
  .mod-btn .m-badge.done { background: var(--green-bg); color: var(--green); }
  .sidebar-foot {
    padding: 10px; border-top: 1px solid var(--border); display: flex; flex-direction: column; gap: 6px;
  }

  /* Main content */
  .main { flex: 1; overflow-y: auto; padding: 18px 22px 48px; }
  .mod-header {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    margin: 22px 0 10px; padding-bottom: 8px; border-bottom: 1px solid var(--border);
  }
  .mod-header:first-child { margin-top: 0; }
  .mod-header h2 { margin: 0; font-size: 15px; font-weight: 700; color: #dbe3f3; }

  /* Scene Card */
  .card {
    background: var(--panel); border: 1px solid var(--border); border-radius: var(--radius);
    padding: 14px 16px; margin-bottom: 12px; transition: border-color .15s, background .15s;
  }
  .card.is-copied { border-color: rgba(99, 102, 241, 0.35); }
  .card.has-audio { border-color: rgba(16, 185, 129, 0.45); }
  .card.dragover { border-color: var(--green); background: rgba(16, 185, 129, 0.08); border-style: dashed; }

  .card-head {
    display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 10px;
  }
  .scene-id {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-weight: 700; font-size: 13px; padding: 3px 8px; border-radius: 6px;
    background: var(--panel-2); border: 1px solid var(--border); color: #c7d2fe;
  }
  .scene-title { font-weight: 600; font-size: 14px; color: var(--text); }
  .scene-meta { font-size: 12px; color: var(--muted); }
  .badge {
    font-size: 11.5px; font-weight: 600; padding: 2px 8px; border-radius: 99px;
  }
  .badge.audio { background: var(--green-bg); color: var(--green); }
  .badge.copied { background: var(--blue-bg); color: #a5b4fc; }
  .badge.edited { background: var(--amber-bg); color: var(--amber); }

  .card-actions { margin-left: auto; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

  .spoken-box {
    background: var(--bg); border: 1px solid var(--border); border-radius: 10px;
    padding: 13px 15px; font-size: 15.5px; line-height: 1.62; color: #f3f6fc;
    user-select: text; white-space: pre-wrap;
  }
  .spoken-textarea {
    width: 100%; min-height: 110px; resize: vertical;
    background: #090c11; border: 1px solid var(--accent); border-radius: 10px;
    padding: 13px 15px; font: inherit; font-size: 15.5px; line-height: 1.62; color: #fff;
  }
  .edit-bar { display: flex; gap: 8px; align-items: center; margin-top: 8px; }

  .media-row {
    margin-top: 10px; display: flex; flex-wrap: wrap; gap: 12px; align-items: center;
  }
  .audio-wrap {
    display: flex; align-items: center; gap: 8px; background: var(--bg);
    border: 1px solid rgba(16,185,129,0.35); border-radius: 8px; padding: 5px 10px; flex: 1; min-width: 260px;
  }
  .audio-wrap audio { height: 32px; flex: 1; min-width: 180px; }
  .video-wrap {
    margin-top: 10px; background: #000; border-radius: 10px; overflow: hidden; border: 1px solid var(--border);
    max-width: 720px;
  }
  .video-wrap video { width: 100%; display: block; max-height: 400px; }
  .hints { margin-top: 8px; display: flex; flex-wrap: wrap; gap: 10px; font-size: 12px; color: var(--muted); }
  .hints span b { color: #b8c2d6; font-weight: 600; }

  /* Focus Mode */
  .focus-wrap { max-width: 980px; margin: 0 auto; }
  .focus-nav {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    margin-bottom: 14px; flex-wrap: wrap;
  }
  .focus-card {
    background: var(--panel); border: 1px solid var(--border); border-radius: 14px;
    padding: 20px 22px;
  }
  .focus-card.dragover { border-color: var(--green); border-style: dashed; background: rgba(16,185,129,0.08); }
  .focus-text {
    background: var(--bg); border: 1px solid var(--border); border-radius: 12px;
    padding: 18px 20px; font-size: 19px; line-height: 1.65; color: #fff; margin: 14px 0;
  }
  .focus-cta { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; margin-bottom: 16px; }
  .focus-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-top: 14px; }
  @media (max-width: 860px) {
    .sidebar { display: none; }
    .focus-grid { grid-template-columns: 1fr; }
  }
  .dropzone {
    border: 1.5px dashed var(--border-hi); border-radius: 10px; padding: 18px;
    text-align: center; color: var(--muted); background: var(--bg); cursor: pointer;
    display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 8px;
  }
  .dropzone:hover { border-color: var(--green); color: var(--text); }

  /* Toast */
  .toast {
    position: fixed; bottom: 18px; right: 18px; z-index: 999;
    background: #10b981; color: #042f2e; font-weight: 700;
    padding: 10px 16px; border-radius: 10px; box-shadow: 0 10px 30px rgba(0,0,0,0.45);
    opacity: 0; transform: translateY(10px); pointer-events: none; transition: opacity .15s, transform .15s;
  }
  .toast.show { opacity: 1; transform: translateY(0); }
  .toast.err { background: var(--red); color: #fff; }
  .kbd {
    font-family: ui-monospace, monospace; font-size: 11px; padding: 1px 5px;
    border-radius: 4px; background: rgba(255,255,255,0.12); border: 1px solid rgba(255,255,255,0.2);
  }
</style>
</head>
<body>
<div class="app">
  <div class="topbar">
    <div class="brand">ElevenLabs · Onboarding</div>
    <div class="series-tabs" id="seriesTabs"></div>
    <div class="spacer"></div>
    <div class="controls">
      <input class="search" id="searchInput" type="search" placeholder="Buscar cena ou palavra..." />
      <div class="seg">
        <button id="modeList" class="active" onclick="setMode('list')">Lista rápida</button>
        <button id="modeFocus" onclick="setMode('focus')">1 por vez</button>
      </div>
    </div>
  </div>

  <div class="progress-bar-wrap">
    <div id="statsText">Carregando...</div>
    <div class="pbar"><i id="pbarFill" style="width:0%"></i></div>
    <div class="filter-pills" id="filterPills">
      <button class="pill active" data-f="all" onclick="setFilter('all')">Todas</button>
      <button class="pill" data-f="no-audio" onclick="setFilter('no-audio')">Sem MP3</button>
      <button class="pill" data-f="not-copied" onclick="setFilter('not-copied')">Não copiadas</button>
      <button class="pill" data-f="has-audio" onclick="setFilter('has-audio')">Com MP3</button>
    </div>
    <div style="margin-left:auto;font-size:12px;">Dica: arraste o MP3 baixado direto sobre qualquer cena para salvar com o nome certo.</div>
  </div>

  <div class="body">
    <aside class="sidebar">
      <div class="sidebar-list" id="sidebarList"></div>
      <div class="sidebar-foot">
        <button class="sm" onclick="copyCurrentScope()">Copiar tudo visível</button>
        <button class="sm ghost" onclick="resetCopied()">Limpar marcação de copiadas</button>
      </div>
    </aside>
    <main class="main" id="mainArea"></main>
  </div>
</div>

<input type="file" id="hiddenAudioInput" accept="audio/*,.mp3,.wav,.m4a" style="display:none" />
<div class="toast" id="toast"></div>

<script>
const state = {
  seriesList: [],
  serie: 'crm',
  data: null,
  selectedMod: 'ALL',
  filter: 'all',
  search: '',
  mode: localStorage.getItem('onb_mode') || 'list',
  focusId: null,
  editingId: null,
  openVideos: new Set(),
  uploadTargetId: null,
  copied: JSON.parse(localStorage.getItem('onb_copied') || '{}'),
};

function saveCopied() {
  localStorage.setItem('onb_copied', JSON.stringify(state.copied));
}

function copiedKey(id) {
  return state.serie + ':' + id;
}

function isCopied(id) {
  return !!state.copied[copiedKey(id)];
}

function markCopied(id) {
  state.copied[copiedKey(id)] = Date.now();
  saveCopied();
}

let toastTimer;
function showToast(msg, isErr = false) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = 'toast show' + (isErr ? ' err' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, 2200);
}

async function copyText(text) {
  // 1) Try native Clipboard API
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) {}
  // 2) Fallback: textarea + execCommand
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    if (ok) return true;
  } catch (_) {}
  // 3) Bulletproof Windows local server clipboard fallback
  try {
    const res = await fetch('/api/clipboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    return res.ok;
  } catch (_) {
    return false;
  }
}

function fmtSec(s) {
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return m > 0 ? m + ':' + String(r).padStart(2, '0') : r + 's';
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

async function loadSeriesList() {
  const res = await fetch('/api/series');
  state.seriesList = await res.json();
  renderSeriesTabs();
}

async function selectSerie(id) {
  state.serie = id;
  state.selectedMod = 'ALL';
  state.editingId = null;
  state.openVideos.clear();
  renderSeriesTabs();
  const res = await fetch('/api/series/' + encodeURIComponent(id));
  state.data = await res.json();
  if (state.data.scenes.length) state.focusId = state.data.scenes[0].id;
  renderAll();
}

function renderSeriesTabs() {
  const wrap = document.getElementById('seriesTabs');
  wrap.innerHTML = state.seriesList.map((s) => {
    const active = s.id === state.serie ? ' active' : '';
    const extra = s.audiosCount > 0 ? ' · ' + s.audiosCount + ' mp3' : '';
    return '<button class="series-tab' + active + '" onclick="selectSerie(\\'' + s.id + '\\')">' +
      esc(s.label) + ' <span class="cnt">(' + s.scenesCount + extra + ')</span></button>';
  }).join('');
}

function getFilteredScenes() {
  if (!state.data) return [];
  const q = state.search.trim().toLowerCase();
  return state.data.scenes.filter((s) => {
    if (state.selectedMod !== 'ALL' && s.modulo !== state.selectedMod) return false;
    if (state.filter === 'no-audio' && s.hasAudio) return false;
    if (state.filter === 'has-audio' && !s.hasAudio) return false;
    if (state.filter === 'not-copied' && isCopied(s.id)) return false;
    if (q) {
      const hay = (s.id + ' ' + s.title + ' ' + s.moduloTitle + ' ' + s.text).toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderStats() {
  if (!state.data) return;
  const all = state.data.scenes;
  const total = all.length;
  const withAudio = all.filter((s) => s.hasAudio).length;
  const copiedCnt = all.filter((s) => isCopied(s.id)).length;
  const chars = all.reduce((a, s) => a + s.chars, 0);
  const sec = all.reduce((a, s) => a + s.durationSec, 0);
  document.getElementById('statsText').innerHTML =
    '<b>' + esc(state.data.label) + '</b>: ' + total + ' cenas · ' +
    '<b style="color:#a5b4fc">' + copiedCnt + '/' + total + ' copiadas</b> · ' +
    '<b style="color:#10b981">' + withAudio + '/' + total + ' MP3</b> · ' +
    chars.toLocaleString('pt-BR') + ' chars (~' + fmtSec(sec) + ')';
  const pct = total ? Math.round(((withAudio || copiedCnt) / total) * 100) : 0;
  document.getElementById('pbarFill').style.width = pct + '%';
}

function renderSidebar() {
  if (!state.data) return;
  const list = document.getElementById('sidebarList');
  const all = state.data.scenes;
  const allDone = all.filter((s) => s.hasAudio).length;
  let html = '<button class="mod-btn' + (state.selectedMod === 'ALL' ? ' active' : '') +
    '" onclick="selectMod(\\'ALL\\')"><span class="m-title">Todos os módulos</span>' +
    '<span class="m-badge">' + all.length + '</span></button>';

  for (const m of state.data.modulos) {
    const ms = all.filter((s) => s.modulo === m.id);
    const doneAudio = ms.filter((s) => s.hasAudio).length;
    const doneCopy = ms.filter((s) => isCopied(s.id)).length;
    const isAllAudio = doneAudio === ms.length && ms.length > 0;
    const badgeTxt = doneAudio > 0 ? (doneAudio + '/' + ms.length + ' mp3') : (doneCopy > 0 ? (doneCopy + '/' + ms.length) : String(ms.length));
    html += '<button class="mod-btn' + (state.selectedMod === m.id ? ' active' : '') +
      '" onclick="selectMod(\\'' + m.id + '\\')" title="' + esc(m.title) + '">' +
      '<span class="m-title">' + esc(m.title) + '</span>' +
      '<span class="m-badge' + (isAllAudio ? ' done' : '') + '">' + badgeTxt + '</span></button>';
  }
  list.innerHTML = html;
}

function renderMain() {
  const main = document.getElementById('mainArea');
  const scenes = getFilteredScenes();
  if (!scenes.length) {
    main.innerHTML = '<div style="padding:40px;text-align:center;color:var(--muted)">Nenhuma cena neste filtro.</div>';
    return;
  }

  if (state.mode === 'focus') {
    renderFocus(main, scenes);
    return;
  }

  // Group by module
  const groups = [];
  const gmap = new Map();
  for (const s of scenes) {
    if (!gmap.has(s.modulo)) {
      const g = { id: s.modulo, title: s.moduloTitle, scenes: [] };
      gmap.set(s.modulo, g);
      groups.push(g);
    }
    gmap.get(s.modulo).scenes.push(s);
  }

  let html = '';
  for (const g of groups) {
    html += '<div class="mod-header">' +
      '<h2>' + esc(g.title) + ' <span style="color:var(--muted);font-weight:400;font-size:13px">(' + g.scenes.length + ' cenas)</span></h2>' +
      '<button class="sm" onclick="copyModule(\\'' + g.id + '\\')">Copiar módulo inteiro</button>' +
      '</div>';
    for (const s of g.scenes) {
      html += renderCardHtml(s);
    }
  }
  main.innerHTML = html;
}

function renderCardHtml(s) {
  const copied = isCopied(s.id);
  const editing = state.editingId === s.id;
  const videoOpen = state.openVideos.has(s.id);
  const cls = 'card' + (s.hasAudio ? ' has-audio' : copied ? ' is-copied' : '');

  let badges = '';
  if (s.hasAudio) badges += '<span class="badge audio">✓ MP3 salvo</span>';
  else if (copied) badges += '<span class="badge copied">Copiado</span>';
  if (s.customized) badges += '<span class="badge edited">Editado</span>';

  let body = '';
  if (editing) {
    body = '<textarea class="spoken-textarea" id="ta-' + s.id + '">' + esc(s.text) + '</textarea>' +
      '<div class="edit-bar">' +
      '<button class="sm primary" onclick="saveEdit(\\'' + s.id + '\\')">Salvar texto</button>' +
      '<button class="sm" onclick="cancelEdit()">Cancelar</button>' +
      (s.customized ? '<button class="sm ghost" onclick="restoreDefault(\\'' + s.id + '\\')">Restaurar padrão</button>' : '') +
      '</div>';
  } else {
    body = '<div class="spoken-box" ondblclick="startEdit(\\'' + s.id + '\\')" title="Clique duplo para editar">' + esc(s.text) + '</div>';
  }

  let audioRow = '';
  if (s.hasAudio) {
    const kb = Math.max(1, Math.round(s.audioSize / 1024));
    audioRow = '<div class="media-row"><div class="audio-wrap">' +
      '<audio controls preload="none" src="/media/' + encodeURIComponent(state.serie) + '/audio/' + encodeURIComponent(s.id) + '.mp3?v=' + s.audioMtime + '"></audio>' +
      '<span class="scene-meta">' + s.id + '.mp3 (' + kb + ' KB)</span>' +
      '<button class="sm ghost" onclick="deleteAudio(\\'' + s.id + '\\')" title="Remover MP3">✕</button>' +
      '</div></div>';
  }

  let videoRow = '';
  if (videoOpen && s.hasVideo) {
    videoRow = '<div class="video-wrap"><video controls autoplay muted playsinline src="/media/' +
      encodeURIComponent(state.serie) + '/video/' + encodeURIComponent(s.id) + '.mp4"></video></div>';
  }

  let hintsHtml = '';
  if (s.hints && s.hints.length) {
    hintsHtml = '<div class="hints">' + s.hints.map((h) => '<span><b>' + esc(h.label) + ':</b> ' + esc(h.value) + '</span>').join('') + '</div>';
  }

  return '<div class="' + cls + '" data-scene="' + s.id + '" ' +
    'ondragover="onDragOver(event, this)" ondragleave="onDragLeave(this)" ondrop="onDropAudio(event, this, \\'' + s.id + '\\')">' +
    '<div class="card-head">' +
      '<span class="scene-id">' + esc(s.id) + '</span>' +
      '<span class="scene-title">' + esc(s.title) + '</span>' +
      '<span class="scene-meta">' + s.chars + ' chars · ~' + fmtSec(s.durationSec) + '</span>' +
      badges +
      '<div class="card-actions">' +
        (s.hasVideo ? '<button class="sm" onclick="toggleVideo(\\'' + s.id + '\\')">' + (videoOpen ? 'Fechar vídeo' : '▶ Vídeo') + '</button>' : '') +
        '<button class="sm" onclick="triggerUpload(\\'' + s.id + '\\')">' + (s.hasAudio ? 'Trocar MP3' : '↑ Salvar MP3') + '</button>' +
        (!editing ? '<button class="sm ghost" onclick="startEdit(\\'' + s.id + '\\')">Editar</button>' : '') +
        '<button class="primary" id="btn-copy-' + s.id + '" onclick="copyScene(\\'' + s.id + '\\', this)">Copiar texto</button>' +
      '</div>' +
    '</div>' +
    body +
    audioRow +
    videoRow +
    hintsHtml +
  '</div>';
}

function renderFocus(main, scenes) {
  let idx = scenes.findIndex((s) => s.id === state.focusId);
  if (idx < 0) { idx = 0; state.focusId = scenes[0].id; }
  const s = scenes[idx];
  const prev = idx > 0 ? scenes[idx - 1] : null;
  const next = idx < scenes.length - 1 ? scenes[idx + 1] : null;
  const copied = isCopied(s.id);
  const editing = state.editingId === s.id;

  const textBlock = editing
    ? '<textarea class="spoken-textarea" id="ta-' + s.id + '" style="min-height:150px;font-size:18px">' + esc(s.text) + '</textarea>' +
      '<div class="edit-bar"><button class="primary" onclick="saveEdit(\\'' + s.id + '\\')">Salvar texto</button>' +
      '<button onclick="cancelEdit()">Cancelar</button></div>'
    : '<div class="focus-text" ondblclick="startEdit(\\'' + s.id + '\\')">' + esc(s.text) + '</div>';

  const audioBox = s.hasAudio
    ? '<div class="dropzone" style="border-color:var(--green);border-style:solid" onclick="triggerUpload(\\'' + s.id + '\\')">' +
        '<div style="color:var(--green);font-weight:700">✓ ' + esc(s.id) + '.mp3 salvo (' + Math.round(s.audioSize/1024) + ' KB)</div>' +
        '<audio controls style="width:100%" onclick="event.stopPropagation()" src="/media/' + encodeURIComponent(state.serie) + '/audio/' + encodeURIComponent(s.id) + '.mp3?v=' + s.audioMtime + '"></audio>' +
        '<div style="font-size:12px">Clique ou arraste outro MP3 aqui para substituir</div>' +
      '</div>'
    : '<div class="dropzone" onclick="triggerUpload(\\'' + s.id + '\\')">' +
        '<div style="font-size:15px;font-weight:600;color:var(--text)">Arraste o MP3 do ElevenLabs aqui</div>' +
        '<div style="font-size:12.5px">Salva automático como <code>' + esc(s.id) + '.mp3</code> na pasta certa</div>' +
        '<button class="sm" style="margin-top:4px">Escolher arquivo MP3</button>' +
      '</div>';

  const videoBox = s.hasVideo
    ? '<div class="video-wrap" style="margin:0"><video controls muted playsinline src="/media/' +
        encodeURIComponent(state.serie) + '/video/' + encodeURIComponent(s.id) + '.mp4"></video></div>'
    : '<div class="dropzone" style="cursor:default;opacity:0.65">Vídeo ainda não gravado para esta série</div>';

  main.innerHTML =
    '<div class="focus-wrap">' +
      '<div class="focus-nav">' +
        '<button ' + (prev ? 'onclick="goFocus(\\'' + prev.id + '\\')"' : 'disabled style="opacity:.4"') + '>← Anterior</button>' +
        '<div style="color:var(--muted);font-size:13px"><b>' + (idx + 1) + ' / ' + scenes.length + '</b> · ' + esc(s.moduloTitle) + '</div>' +
        '<button ' + (next ? 'onclick="goFocus(\\'' + next.id + '\\')"' : 'disabled style="opacity:.4"') + '>Próxima →</button>' +
      '</div>' +
      '<div class="focus-card" ondragover="onDragOver(event, this)" ondragleave="onDragLeave(this)" ondrop="onDropAudio(event, this, \\'' + s.id + '\\')">' +
        '<div class="card-head">' +
          '<span class="scene-id">' + esc(s.id) + '</span>' +
          '<span class="scene-title" style="font-size:16px">' + esc(s.title) + '</span>' +
          '<span class="scene-meta">' + s.chars + ' chars · ~' + fmtSec(s.durationSec) + '</span>' +
          (s.hasAudio ? '<span class="badge audio">✓ MP3 salvo</span>' : copied ? '<span class="badge copied">Copiado</span>' : '') +
          '<div class="card-actions">' +
            (!editing ? '<button class="sm ghost" onclick="startEdit(\\'' + s.id + '\\')">Editar texto</button>' : '') +
          '</div>' +
        '</div>' +
        textBlock +
        '<div class="focus-cta">' +
          '<button class="primary lg" id="focus-copy-btn" onclick="copyScene(\\'' + s.id + '\\', this)">Copiar texto <span class="kbd">C</span></button>' +
          (next ? '<button class="lg" onclick="copyAndNext(\\'' + s.id + '\\', \\'' + next.id + '\\')">Copiar e ir para próxima <span class="kbd">N</span></button>' : '') +
        '</div>' +
        '<div class="focus-grid">' + audioBox + videoBox + '</div>' +
      '</div>' +
    '</div>';
}

function renderAll() {
  document.getElementById('modeList').className = state.mode === 'list' ? 'active' : '';
  document.getElementById('modeFocus').className = state.mode === 'focus' ? 'active' : '';
  document.querySelectorAll('#filterPills .pill').forEach((b) => {
    b.className = 'pill' + (b.dataset.f === state.filter ? ' active' : '');
  });
  renderStats();
  renderSidebar();
  renderMain();
}

function setMode(m) {
  state.mode = m;
  localStorage.setItem('onb_mode', m);
  renderAll();
}

function setFilter(f) {
  state.filter = f;
  renderAll();
}

function selectMod(m) {
  state.selectedMod = m;
  const scenes = getFilteredScenes();
  if (scenes.length) state.focusId = scenes[0].id;
  renderAll();
  document.getElementById('mainArea').scrollTop = 0;
}

function goFocus(id) {
  state.focusId = id;
  state.editingId = null;
  renderAll();
}

async function copyScene(id, btnEl) {
  const s = state.data.scenes.find((x) => x.id === id);
  if (!s) return;
  const ok = await copyText(s.text);
  if (!ok) {
    showToast('Não consegui copiar — selecione o texto e aperte Ctrl+C', true);
    return;
  }
  markCopied(id);
  showToast('Copiado: ' + id + ' (' + s.chars + ' chars)');
  if (btnEl) {
    const old = btnEl.innerHTML;
    btnEl.classList.add('copied');
    btnEl.textContent = '✓ Copiado!';
    setTimeout(() => {
      renderStats();
      renderSidebar();
      if (state.filter === 'not-copied') renderMain();
      else {
        btnEl.classList.remove('copied');
        btnEl.innerHTML = old;
        const card = btnEl.closest('.card');
        if (card && !card.classList.contains('has-audio')) card.classList.add('is-copied');
      }
    }, 900);
  }
}

async function copyAndNext(id, nextId) {
  const s = state.data.scenes.find((x) => x.id === id);
  if (!s) return;
  const ok = await copyText(s.text);
  if (ok) {
    markCopied(id);
    showToast('Copiado ' + id + ' → próxima: ' + nextId);
    state.focusId = nextId;
    renderAll();
  }
}

async function copyModule(modId) {
  const scenes = state.data.scenes.filter((s) => s.modulo === modId);
  const text = scenes.map((s) => s.text).join('\\n\\n');
  const ok = await copyText(text);
  if (ok) {
    scenes.forEach((s) => markCopied(s.id));
    showToast('Módulo ' + modId.toUpperCase() + ' copiado (' + scenes.length + ' cenas, ' + text.length + ' chars)');
    renderAll();
  }
}

async function copyCurrentScope() {
  const scenes = getFilteredScenes();
  const text = scenes.map((s) => s.text).join('\\n\\n');
  const ok = await copyText(text);
  if (ok) showToast(scenes.length + ' cenas copiadas (' + text.length + ' chars)');
}

function resetCopied() {
  for (const k of Object.keys(state.copied)) {
    if (k.startsWith(state.serie + ':')) delete state.copied[k];
  }
  saveCopied();
  showToast('Marcações de cópia limpas');
  renderAll();
}

function toggleVideo(id) {
  if (state.openVideos.has(id)) state.openVideos.delete(id);
  else state.openVideos.add(id);
  renderMain();
}

function startEdit(id) {
  state.editingId = id;
  renderMain();
  const ta = document.getElementById('ta-' + id);
  if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
}

function cancelEdit() {
  state.editingId = null;
  renderMain();
}

async function saveEdit(id) {
  const ta = document.getElementById('ta-' + id);
  if (!ta) return;
  const text = ta.value.trim();
  const res = await fetch('/api/series/' + encodeURIComponent(state.serie) + '/scenes/' + encodeURIComponent(id) + '/text', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) { showToast('Erro ao salvar texto', true); return; }
  state.editingId = null;
  await refreshCurrentSerie();
  showToast('Texto salvo em audio/texto/' + id + '.txt');
}

async function restoreDefault(id) {
  const s = state.data.scenes.find((x) => x.id === id);
  if (!s) return;
  const res = await fetch('/api/series/' + encodeURIComponent(state.serie) + '/scenes/' + encodeURIComponent(id) + '/text', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: s.defaultSpoken }),
  });
  if (res.ok) {
    state.editingId = null;
    await refreshCurrentSerie();
    showToast('Texto restaurado do roteiro');
  }
}

function triggerUpload(id) {
  state.uploadTargetId = id;
  const input = document.getElementById('hiddenAudioInput');
  input.value = '';
  input.click();
}

document.getElementById('hiddenAudioInput').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  if (file && state.uploadTargetId) {
    await uploadAudioFile(state.uploadTargetId, file);
  }
});

function onDragOver(e, el) {
  e.preventDefault();
  el.classList.add('dragover');
}

function onDragLeave(el) {
  el.classList.remove('dragover');
}

async function onDropAudio(e, el, id) {
  e.preventDefault();
  el.classList.remove('dragover');
  const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (!file) return;
  await uploadAudioFile(id, file);
}

async function uploadAudioFile(id, file) {
  const buf = await file.arrayBuffer();
  const res = await fetch('/api/series/' + encodeURIComponent(state.serie) + '/scenes/' + encodeURIComponent(id) + '/audio', {
    method: 'POST',
    headers: { 'Content-Type': file.type || 'audio/mpeg' },
    body: buf,
  });
  if (!res.ok) {
    showToast('Erro ao salvar MP3', true);
    return;
  }
  await refreshCurrentSerie();
  await loadSeriesList();
  showToast('MP3 salvo: ' + state.serie + '/audio/' + id + '.mp3');
}

async function deleteAudio(id) {
  const res = await fetch('/api/series/' + encodeURIComponent(state.serie) + '/scenes/' + encodeURIComponent(id) + '/audio', {
    method: 'DELETE',
  });
  if (res.ok) {
    await refreshCurrentSerie();
    await loadSeriesList();
    showToast('MP3 removido: ' + id);
  }
}

async function refreshCurrentSerie() {
  const res = await fetch('/api/series/' + encodeURIComponent(state.serie));
  state.data = await res.json();
  renderAll();
}

document.getElementById('searchInput').addEventListener('input', (e) => {
  state.search = e.target.value;
  renderMain();
});

document.addEventListener('keydown', (e) => {
  if (state.mode !== 'focus') return;
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  const scenes = getFilteredScenes();
  const idx = scenes.findIndex((s) => s.id === state.focusId);
  if (idx < 0) return;
  if (e.key === 'c' || e.key === 'C') {
    e.preventDefault();
    copyScene(scenes[idx].id, document.getElementById('focus-copy-btn'));
  } else if (e.key === 'n' || e.key === 'N') {
    if (idx < scenes.length - 1) {
      e.preventDefault();
      copyAndNext(scenes[idx].id, scenes[idx + 1].id);
    }
  } else if (e.key === 'ArrowRight' && idx < scenes.length - 1) {
    e.preventDefault();
    goFocus(scenes[idx + 1].id);
  } else if (e.key === 'ArrowLeft' && idx > 0) {
    e.preventDefault();
    goFocus(scenes[idx - 1].id);
  }
});

(async () => {
  await loadSeriesList();
  await selectSerie('crm');
})();
</script>
</body>
</html>`;

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://localhost:${PORT}`);
    const pathname = decodeURIComponent(url.pathname);

    if (req.method === 'GET' && pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(HTML);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/series') {
      sendJson(res, 200, getSeriesSummary());
      return;
    }

    if (req.method === 'POST' && pathname === '/api/clipboard') {
      const raw = await readBody(req, 2 * 1024 * 1024);
      const { text } = JSON.parse(raw.toString('utf8'));
      if (typeof text !== 'string') {
        sendJson(res, 400, { error: 'text required' });
        return;
      }
      await setWindowsClipboard(text);
      sendJson(res, 200, { ok: true });
      return;
    }

    const serieMatch = pathname.match(/^\/api\/series\/([a-z0-9-]+)$/);
    if (req.method === 'GET' && serieMatch) {
      const serie = serieMatch[1];
      const data = parseRoteiro(serie);
      if (!data) {
        sendJson(res, 404, { error: 'serie not found' });
        return;
      }
      sendJson(res, 200, data);
      return;
    }

    const textMatch = pathname.match(/^\/api\/series\/([a-z0-9-]+)\/scenes\/([a-z0-9-]+)\/text$/);
    if (req.method === 'PUT' && textMatch) {
      const [, serie, id] = textMatch;
      if (!existsSync(join(here, serie, 'roteiro.md'))) {
        sendJson(res, 404, { error: 'serie not found' });
        return;
      }
      const raw = await readBody(req, 1024 * 1024);
      const { text } = JSON.parse(raw.toString('utf8'));
      if (typeof text !== 'string' || !text.trim()) {
        sendJson(res, 400, { error: 'empty text' });
        return;
      }
      const dir = join(here, serie, 'audio', 'texto');
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, `${id}.txt`), `${text.trim()}\n`, 'utf8');
      regenerarNarracaoTxt(serie);
      sendJson(res, 200, { ok: true });
      return;
    }

    const audioMatch = pathname.match(/^\/api\/series\/([a-z0-9-]+)\/scenes\/([a-z0-9-]+)\/audio$/);
    if (audioMatch) {
      const [, serie, id] = audioMatch;
      if (!existsSync(join(here, serie, 'roteiro.md'))) {
        sendJson(res, 404, { error: 'serie not found' });
        return;
      }
      const audioDir = join(here, serie, 'audio');
      const filePath = join(audioDir, `${id}.mp3`);
      if (req.method === 'POST') {
        const buf = await readBody(req, 50 * 1024 * 1024);
        if (!buf.length) {
          sendJson(res, 400, { error: 'empty audio' });
          return;
        }
        mkdirSync(audioDir, { recursive: true });
        writeFileSync(filePath, buf);
        sendJson(res, 200, { ok: true, size: buf.length });
        return;
      }
      if (req.method === 'DELETE') {
        if (existsSync(filePath)) unlinkSync(filePath);
        sendJson(res, 200, { ok: true });
        return;
      }
    }

    const mediaMatch = pathname.match(/^\/media\/([a-z0-9-]+)\/(video|audio)\/([a-z0-9-]+)\.(mp4|mp3)$/);
    if (req.method === 'GET' && mediaMatch) {
      const [, serie, kind, id, ext] = mediaMatch;
      if (!existsSync(join(here, serie, 'roteiro.md'))) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const filePath =
        kind === 'video'
          ? join(here, serie, 'capturas', `${id}.mp4`)
          : join(here, serie, 'audio', `${id}.mp3`);
      streamMedia(req, res, filePath, ext === 'mp4' ? 'video/mp4' : 'audio/mpeg');
      return;
    }

    res.writeHead(404);
    res.end('Not found');
  } catch (err) {
    sendJson(res, 500, { error: String(err?.message || err) });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Painel ElevenLabs pronto em http://localhost:${PORT}`);
});
