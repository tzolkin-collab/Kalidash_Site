/*! Kalidash Connect — servido pela API em /connect.js
 *
 * Instalação: uma tag de script com a chave PUBLICÁVEL do projeto (escopo forms:write, emitida em Projetos > Chaves).
 *   <script src="https://API/connect.js" data-key="kld_live_..." defer></script>
 *
 * Não renderiza nem estiliza nada e não impede o envio normal do formulário: no evento "submit" ele lê os
 * campos, monta sempre o mesmo JSON e manda para a API em segundo plano. Quais formulários observar vem do
 * painel (Projetos > formulários rastreados), pela rota /api/connect/config.
 * Evento para a página: window "kalidash:lead" com detail { ok, status, form, eventId }.
 *
 * Conversão: cada envio leva um event_id. A API grava 1 lead por id e manda o Lead pela API de Conversões da Meta
 * (e o generate_lead pelo GA4, se configurado) com esse id. No mesmo submit o connect.js dispara, se a página tiver:
 *   - Pixel da Meta: fbq('track','Lead',…,{eventID}) — a Meta junta com o do servidor e conta 1 lead;
 *   - GA4 (gtag): generate_lead, só quando o servidor NÃO manda o GA4 (config.serverSide.ga4);
 *   - dataLayer: lead_form_submitted (para o GTM), e Microsoft Clarity (tags e evento).
 * A LP NÃO deve disparar o próprio Lead no envio (contaria em dobro). data-pixel="off" e data-ga="off" na tag
 * desligam o disparo no navegador. O mesmo lead reenviado (clique duplo) reaproveita o event_id e não dispara de
 * novo; envio que a API recusaria (sem contato, robô) não dispara, nem no Clarity.
 * data-ga-id="G-XXXX" (opcional) diz qual propriedade do GA4 a LP usa, para ler o ga_session_id do cookie certo; sem
 * ele vale o primeiro cookie _ga_<ID> da página.
 *
 * Configuração: a última que chegou fica guardada (localStorage, por chave), e a página observa os formulários sem
 * esperar a API. Se a API falhar, tenta de novo (1 s, 3 s, 9 s). Envio feito antes de qualquer configuração chegar
 * guarda uma cópia do formulário e é mandado quando ela chega, se a página ainda estiver aberta.
 */
(function () {
  'use strict';
  var tag = document.currentScript || document.querySelector('script[data-key][src*="connect.js"]');
  if (!tag) return;
  var key = tag.getAttribute('data-key') || '';
  if (!/^kld_(live|test)_[A-Za-z0-9_-]{20,}$/.test(key)) {
    if (window.console) console.warn('[Kalidash Connect] data-key ausente ou inválido.');
    return;
  }
  var base = (tag.getAttribute('data-endpoint') || '').replace(/\/$/, '');
  if (!base) {
    try { base = new URL(tag.src, location.href).origin; } catch (e) { return; }
  }
  var headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key };
  var forms = [], serverSide = {}, env = 'live';
  var pixelOn = tag.getAttribute('data-pixel') !== 'off', gaOn = tag.getAttribute('data-ga') !== 'off';
  var FIELDS = ['nome', 'email', 'telefone', 'empresa', 'cargo', 'interesse', 'mensagem'];
  var ALIASES = {
    nome: ['nome', 'name', 'fullname', 'nomecompleto', 'yourname'],
    email: ['email', 'mail', 'youremail'],
    telefone: ['telefone', 'phone', 'tel', 'whatsapp', 'celular', 'fone'],
    empresa: ['empresa', 'company', 'organization'],
    cargo: ['cargo', 'role', 'job', 'jobtitle'],
    interesse: ['interesse', 'interest', 'assunto', 'subject'],
    mensagem: ['mensagem', 'message', 'msg', 'texto', 'desafio']
  };

  function norm(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

  function pick(form, field, map) {
    var sel = map && map[field];
    if (sel) {
      var el = form.querySelector(sel) || document.querySelector(sel);
      return el && el.value ? String(el.value) : '';
    }
    var els = form.elements, list = ALIASES[field], i, e;
    for (i = 0; i < els.length; i++) {
      e = els[i];
      if (!e.name && !e.id) continue;
      if (e.type === 'password' || e.type === 'hidden' || e.type === 'file') continue;
      if (list.indexOf(norm(e.name)) >= 0 || list.indexOf(norm(e.id)) >= 0 ||
          (field === 'email' && e.type === 'email') || (field === 'telefone' && e.type === 'tel') ||
          (field === 'mensagem' && e.tagName === 'TEXTAREA')) {
        if (e.value) return String(e.value);
      }
    }
    return '';
  }

  /* utm:begin — convenção de UTMs (docs/tracking.md), a mesma da API (text.NormalizeUTM), do admin e do site
   * (apps/site/src/lib/trackingCore.ts): minúsculas, sem acento, espaço ou "+" viram "_", e só [a-z0-9_-].
   * apps/site/test-unit/trackingCore.test.ts confere este trecho pelos casos de utm_vectors.json. */
  var FOLD = {};
  (function () {
    var table = [['áàãâäåāăą', 'a'], ['éèêëēĕėęě', 'e'], ['íìîïĩīĭį', 'i'], ['óòõôöøōŏő', 'o'], ['úùûüũūŭůűų', 'u'],
      ['çćčĉċ', 'c'], ['ñńňņ', 'n'], ['ýÿŷ', 'y'], ['śšşŝș', 's'], ['źžż', 'z'], ['ğĝġģ', 'g'],
      ['řŕ', 'r'], ['ťţț', 't'], ['ď', 'd'], ['ľĺ', 'l'], ['ķ', 'k'], ['ĵ', 'j'], ['ĥ', 'h'],
      ['łı', 'l'], ['đð', 'd']], i, j;
    for (i = 0; i < table.length; i++) for (j = 0; j < table[i][0].length; j++) FOLD[table[i][0].charAt(j)] = table[i][1];
    FOLD['ß'] = 'ss'; FOLD['æ'] = 'ae'; FOLD['œ'] = 'oe'; FOLD['þ'] = 'th'; FOLD['ı'] = 'i';
  })();
  function normalizeUTM(v) {
    var s = String(v || '').trim().toLowerCase(), out = '', i, ch;
    for (i = 0; i < s.length; i++) { ch = s.charAt(i); out += Object.prototype.hasOwnProperty.call(FOLD, ch) ? FOLD[ch] : ch; }
    return out.replace(/[\t\n\f\r +]+/g, '_').replace(/[^a-z0-9_-]+/g, '');
  }
  /* utm:end */

  /* Atribuição, mesma lógica do site (apps/site/src/lib/tracking.ts): as UTMs e ids de clique são guardados ao
   * chegar à página, não lidos só no envio. Assim quem entra com UTM e converte em outra página da LP (ou volta
   * depois por um link limpo) continua atribuído.
   *   · último toque (utm_*, ids de clique): troca inteiro quando chega uma nova campanha; expira em 90 dias.
   *   · primeiro toque (first_utm_*, first_click, first_referrer, landing_page, first_seen_at): gravado uma vez e
   *     nunca sobrescrito, e enviado inteiro (a peça, o tipo de clique de anúncio e o site da primeira visita).
   * Guardado no localStorage do domínio da LP (kld_attr); referência externa no sessionStorage (kld_referrer). */
  var UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
  var CLICK_KEYS = ['gclid', 'gbraid', 'wbraid', 'fbclid'];
  var LAST_KEYS = UTM_KEYS.concat(CLICK_KEYS);
  var STORE_KEY = 'kld_attr', REFERRER_KEY = 'kld_referrer', TTL = 90 * 24 * 60 * 60 * 1000;

  function readStore() { try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function writeStore(s) { try { localStorage.setItem(STORE_KEY, JSON.stringify(s)); } catch (e) { /* modo privado */ } }

  function touchFromUrl() {
    var q = new URLSearchParams(location.search), t = {}, i, v;
    for (i = 0; i < LAST_KEYS.length; i++) {
      v = (q.get(LAST_KEYS[i]) || '').trim();
      // Convenção de UTMs; ids de clique ficam como vieram (diferenciam maiúsculas).
      if (v && LAST_KEYS[i].indexOf('utm_') === 0) v = normalizeUTM(v);
      if (v) t[LAST_KEYS[i]] = v.slice(0, 300);
    }
    return t;
  }
  function hasTouch(t) { for (var i = 0; i < LAST_KEYS.length; i++) if (t[LAST_KEYS[i]]) return true; return false; }

  /* Referência de outro site nesta visita (navegação interna não conta como origem). */
  function externalReferrer() {
    try {
      if (document.referrer && new URL(document.referrer).host !== location.host) return document.referrer.slice(0, 500);
    } catch (e) { /* referrer inválido */ }
    return '';
  }

  /* lasttouch:begin — a mesma regra do site (trackingCore.nextLastTouch), conferida pelos mesmos casos.
   * URL com UTM ou id de clique vira o último toque; a primeira página vinda de outro site sem UTM (busca, indicação)
   * troca o último toque por esse site; o resto mantém o que estava. */
  function nextLastTouch(prev, urlTouch, referrer, landing, now) {
    var next = {}, k, has = false;
    for (k in urlTouch) if (Object.prototype.hasOwnProperty.call(urlTouch, k)) { next[k] = urlTouch[k]; has = true; }
    if (has) {
      next.at = now;
      if (urlTouch.fbclid) next.fbclid_at = prev && prev.fbclid === urlTouch.fbclid && prev.fbclid_at ? prev.fbclid_at : now;
      return next;
    }
    if (landing && referrer) return { referrer: referrer, at: now };
    return prev;
  }
  /* lasttouch:end */

  // Roda uma vez por carregamento (a LP troca de página recarregando): é sempre a primeira página da visita à página.
  function captureAttribution() {
    var now = Date.now(), store = readStore(), touch = touchFromUrl(), referrer = externalReferrer();
    store.last = nextLastTouch(store.last, touch, referrer, true, now);
    if (!store.first) {
      var first = {}, k;
      for (k in touch) if (Object.prototype.hasOwnProperty.call(touch, k)) first[k] = touch[k];
      first.at = now;
      first.landing_page = location.pathname + location.search;
      if (referrer) first.referrer = referrer;
      store.first = first;
    }
    writeStore(store);
    try {
      if (referrer && !sessionStorage.getItem(REFERRER_KEY)) sessionStorage.setItem(REFERRER_KEY, referrer);
    } catch (e) { /* sem sessionStorage */ }
  }

  function cookie(name) {
    var m = document.cookie.match(new RegExp('(?:^|;)\\s*' + name.replace(/[.$?*|{}()[\]\\/+^]/g, '\\$&') + '=([^;]+)'));
    return m ? decodeURIComponent(m[1]) : '';
  }

  /* _ga = "GA1.1.<rand>.<ts>" → client_id "<rand>.<ts>". */
  function gaClientId() {
    var p = cookie('_ga').split('.');
    return p.length >= 4 ? p[p.length - 2] + '.' + p[p.length - 1] : '';
  }

  /* _ga_<ID> = "GS1.1.<session>.…" (antigo) ou "GS2.1.s<session>$o1$g1…" (atual) → session_id. Sem ele o
   * generate_lead do servidor (Measurement Protocol) chega ao GA4 sem a visita, como "(not set)". */
  var gaId = (tag.getAttribute('data-ga-id') || '').replace(/^G-/i, '');
  function gaSession(value) {
    var p = String(value || '').split('.'), raw;
    if (p.length < 3 || !/^GS\d$/.test(p[0])) return '';
    raw = p[2].charAt(0) === 's' ? p[2].slice(1).split('$')[0] : p[2];
    return /^\d+$/.test(raw) ? raw : '';
  }
  function gaSessionId() {
    var own = gaId ? gaSession(cookie('_ga_' + gaId)) : '', parts = document.cookie.split(';'), i, eq, s;
    if (own) return own;
    for (i = 0; i < parts.length; i++) {
      eq = parts[i].indexOf('=');
      if (eq > 0 && /^_ga_[A-Z0-9]+$/i.test(parts[i].slice(0, eq).trim())) {
        s = gaSession(parts[i].slice(eq + 1).trim());
        if (s) return s;
      }
    }
    return '';
  }

  /* A URL atual vence o último toque guardado (o anúncio mais recente). */
  function attribution() {
    var now = Date.now(), store = readStore(), current = touchFromUrl(), last = {}, i, k;
    if (hasTouch(current)) {
      last = current;
      if (current.fbclid) last.fbclid_at = store.last && store.last.fbclid === current.fbclid && store.last.fbclid_at ? store.last.fbclid_at : now;
    } else if (store.last && store.last.at && now - store.last.at < TTL) {
      last = store.last;
    }
    var a = { page_url: location.href.split('#')[0], device: window.innerWidth < 768 ? 'mobile' : 'desktop' };
    for (i = 0; i < LAST_KEYS.length; i++) { k = LAST_KEYS[i]; if (last[k]) a[k] = last[k]; }
    if (last.fbclid && last.fbclid_at) a.fbclid_at = String(last.fbclid_at);

    var first = store.first;
    if (first) {
      for (i = 0; i < UTM_KEYS.length; i++) if (first[UTM_KEYS[i]]) a['first_' + UTM_KEYS[i]] = first[UTM_KEYS[i]];
      // Só o tipo do clique: diz se a descoberta foi por anúncio (o id em si foi no envio daquela visita, se houve).
      for (i = 0; i < CLICK_KEYS.length; i++) if (first[CLICK_KEYS[i]]) { a.first_click = CLICK_KEYS[i]; break; }
      if (first.referrer) a.first_referrer = first.referrer;
      if (first.landing_page) a.landing_page = first.landing_page;
      if (first.at) a.first_seen_at = new Date(first.at).toISOString();
    }

    // Último toque vindo de outro site (busca, indicação) é a origem da conversão; sem ele, o site de origem da sessão.
    var referrer = !hasTouch(last) && last.referrer ? last.referrer : '';
    try { referrer = referrer || sessionStorage.getItem(REFERRER_KEY) || ''; } catch (e) { /* sem sessionStorage */ }
    if (!referrer && document.referrer && document.referrer.indexOf(location.origin) !== 0) referrer = document.referrer;
    if (referrer) a.referrer = referrer;

    try {
      var fbp = cookie('_fbp');
      if (fbp) a._fbp = fbp;
      // _fbc: o cookie do Pixel; sem ele (Pixel bloqueado no clique), monta a partir do fbclid guardado.
      var fbc = cookie('_fbc') || (last.fbclid ? 'fb.1.' + (last.fbclid_at || now) + '.' + last.fbclid : '');
      if (fbc) a._fbc = fbc;
      var cid = gaClientId();
      if (cid) a.ga_client_id = cid;
      var sid = gaSessionId();
      if (sid) a.ga_session_id = sid;
    } catch (e) { /* cookies bloqueados */ }
    return a;
  }

  /* Microsoft Clarity, se a página já o carrega: marca a gravação com a campanha e, no envio, com o lead.
   * O connect.js não instala o Clarity; só usa o que a LP já tem. */
  function clarity() {
    try { if (typeof window.clarity === 'function') window.clarity.apply(null, arguments); } catch (e) { /* bloqueado */ }
  }
  function tagClarity(a) {
    var keys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'first_utm_source', 'first_utm_campaign'], i;
    for (i = 0; i < keys.length; i++) if (a[keys[i]]) clarity('set', keys[i], String(a[keys[i]]));
  }

  captureAttribution();
  tagClarity(attribution());

  function newEventId() {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* http sem localhost */ }
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12) + '-' + Math.random().toString(36).slice(2, 12);
  }

  /* Conversão no navegador, no próprio submit (a página pode sair antes da resposta). Teste (kld_test_) não dispara. */
  function trackBrowser(eventId, cfg, attr) {
    if (env === 'test') return;
    var name = String(cfg.name || cfg.selector).slice(0, 100);
    if (pixelOn) {
      try { if (typeof window.fbq === 'function') window.fbq('track', 'Lead', { content_name: name }, { eventID: eventId }); } catch (e) { /* bloqueado */ }
    }
    if (gaOn && !serverSide.ga4) {
      try { if (typeof window.gtag === 'function') window.gtag('event', 'generate_lead', { form_name: name, event_id: eventId }); } catch (e) { /* bloqueado */ }
    }
    try {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ event: 'lead_form_submitted', form_name: name, event_id: eventId, lead_source: 'connect', utm_source: attr.utm_source, utm_medium: attr.utm_medium, utm_campaign: attr.utm_campaign });
    } catch (e) { /* sem dataLayer */ }
    // Clarity: o formulário, o event_id (o mesmo do lead no CRM e na Meta), a conversão e prioridade de gravação.
    // Só aqui, depois das mesmas regras da API: antes envio de robô e formulário inválido viravam lead_submitted.
    clarity('set', 'lead_form', name);
    clarity('set', 'event_id', eventId);
    clarity('event', 'lead_submitted');
    clarity('upgrade', 'lead_submitted');
  }

  /* Mesmas regras de handleConnectLead (connect_ingest.go): nome; e-mail válido ou telefone com 8 a 15 dígitos;
   * e-mail, se houver, válido. Um envio que a API recusaria não vira conversão no navegador. */
  function acceptable(lead) {
    var email = String(lead.email || '').trim(), phone = String(lead.telefone || '').replace(/\D/g, '');
    if (!String(lead.nome || '').trim()) return false;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false;
    if (phone && (phone.length < 8 || phone.length > 15)) return false;
    return !!(email || phone);
  }

  /* Um event_id por lead: o mesmo formulário reenviado com os mesmos dados em até 10 minutos (clique duplo, nova
   * tentativa) reaproveita o id, e a API responde "duplicate" sem gravar o 2º lead nem mandar a 2ª conversão.
   * Dados diferentes (outra pessoa no mesmo formulário) ganham um id novo. */
  var SUBMISSION_TTL = 10 * 60 * 1000;
  function submission(form, lead) {
    var sig = JSON.stringify(lead), now = Date.now(), prev = form.__kldSubmission;
    if (prev && prev.sig === sig && now - prev.at < SUBMISSION_TTL) return prev;
    form.__kldSubmission = { id: newEventId(), sig: sig, at: now, tracked: false };
    return form.__kldSubmission;
  }

  function notify(detail) {
    try { window.dispatchEvent(new CustomEvent('kalidash:lead', { detail: detail })); } catch (e) { /* IE antigo: sem evento */ }
  }

  function find(root, selector) {
    try { return root.querySelector(selector); } catch (e) { return null; }
  }

  function send(form, cfg) {
    var consent = cfg.consentSelector && (find(form, cfg.consentSelector) || find(document, cfg.consentSelector));
    if (consent && consent.type === 'checkbox' && !consent.checked) return;
    var lead = {}, i;
    for (i = 0; i < FIELDS.length; i++) lead[FIELDS[i]] = pick(form, FIELDS[i], cfg.fields) || null;
    var hp = form.querySelector('[name="website"], [name="_hp"]'); // armadilha para robôs, se a página tiver
    var attr = attribution(), sub = submission(form, lead), eventId = sub.id;
    var body = {
      event_id: eventId,
      form: cfg.selector,
      lead: lead,
      website: hp && hp.value ? hp.value : '',
      attribution: attr,
      context: { submittedAt: new Date().toISOString(), consent: consent ? true : null }
    };
    tagClarity(attr);
    // Conversão no navegador só para o 1º envio de um lead que a API vai aceitar (mesmas regras do servidor):
    // honeypot vazio, nome e um contato válido. Reenvio do mesmo lead (clique duplo) não dispara de novo.
    if (!sub.tracked && !(hp && hp.value) && acceptable(lead)) {
      sub.tracked = true;
      trackBrowser(eventId, cfg, attr);
    }
    fetch(base + '/api/connect/leads', { method: 'POST', headers: headers, body: JSON.stringify(body), keepalive: true })
      .then(function (r) { notify({ ok: r.ok, status: r.status, form: cfg.selector, eventId: eventId }); })
      .catch(function () { notify({ ok: false, status: 0, form: cfg.selector, eventId: eventId }); });
  }

  function matchForm(form) {
    for (var i = 0; i < forms.length; i++) {
      try { if (form.matches(forms[i].selector)) return forms[i]; } catch (e) { /* seletor inválido: ignora */ }
    }
    return null;
  }

  function applyConfig(cfg) {
    forms = (cfg && cfg.forms) || [];
    serverSide = (cfg && cfg.serverSide) || {};
    env = (cfg && cfg.env) || 'live';
  }

  // Última configuração desta chave: a página observa os formulários na hora, sem esperar a API.
  var CFG_KEY = 'kld_cfg_' + key.slice(-12), loaded = false, pending = [];
  try { var saved = JSON.parse(localStorage.getItem(CFG_KEY) || 'null'); if (saved && saved.forms) applyConfig(saved); } catch (e) { /* sem armazenamento */ }

  function cloneFormWithValues(form) {
    var copy = form.cloneNode(true), origSel, copySel, origTa, copyTa, i, j;
    // cloneNode(true) não copia a opção selecionada de <select> nem o texto digitado em <textarea>.
    origSel = form.querySelectorAll('select');
    copySel = copy.querySelectorAll('select');
    for (i = 0; i < origSel.length && i < copySel.length; i++) {
      copySel[i].selectedIndex = origSel[i].selectedIndex;
      for (j = 0; j < origSel[i].options.length && j < copySel[i].options.length; j++) {
        copySel[i].options[j].selected = origSel[i].options[j].selected;
      }
    }
    origTa = form.querySelectorAll('textarea');
    copyTa = copy.querySelectorAll('textarea');
    for (i = 0; i < origTa.length && i < copyTa.length; i++) {
      copyTa[i].value = origTa[i].value;
    }
    return copy;
  }

  // Ouve no documento (fase de captura): vale também para formulários criados depois, como modais.
  document.addEventListener('submit', function (ev) {
    var form = ev.target, cfg;
    if (!form || !form.matches) return;
    if (!loaded && !forms.length) {
      // Nenhuma configuração ainda (primeira visita com a API lenta): guarda uma cópia com os valores digitados (o
      // formulário costuma ser limpo depois do envio) e manda quando a configuração chegar. Antes o lead se perdia.
      if (pending.length < 5) pending.push({ form: form, copy: cloneFormWithValues(form) });
      return;
    }
    cfg = matchForm(form);
    if (cfg) send(form, cfg);
  }, true);

  function drain() {
    var list = pending, i, cfg;
    pending = [];
    for (i = 0; i < list.length; i++) {
      cfg = matchForm(list[i].form) || matchForm(list[i].copy);
      if (cfg) send(list[i].copy, cfg);
    }
  }

  function loadConfig(attempt) {
    fetch(base + '/api/connect/config', { headers: { Authorization: 'Bearer ' + key } })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
      .then(function (cfg) {
        applyConfig(cfg);
        loaded = true;
        try { localStorage.setItem(CFG_KEY, JSON.stringify({ forms: forms, serverSide: serverSide, env: env })); } catch (e) { /* sem armazenamento */ }
        notify({ ready: true, forms: forms.length });
        drain();
      })
      .catch(function (s) {
        // Chave recusada (revogada ou de outro projeto): nova tentativa não resolve, e a configuração guardada sai.
        if (s === 401 || s === 403) {
          applyConfig(null);
          loaded = true;
          try { localStorage.removeItem(CFG_KEY); } catch (e) { /* sem armazenamento */ }
        } else if (attempt < 3) {
          setTimeout(function () { loadConfig(attempt + 1); }, 1000 * Math.pow(3, attempt));
          return;
        }
        if (window.console) console.warn('[Kalidash Connect] não consegui carregar a configuração (' + s + ').');
      });
  }
  loadConfig(0);
})();
