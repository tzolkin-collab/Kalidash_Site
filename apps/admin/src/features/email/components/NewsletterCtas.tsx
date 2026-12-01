import { useEffect, useMemo, useState } from 'react';
import { ExternalLink, RotateCcw } from 'lucide-react';
import { ErrorBanner, Field, SampleBanner, Switch } from '../../../shared/components/ui';
import { LoadingState } from '../../../shared/components/LoadingState';
import { LabelBadge } from '../../../shared/components/badges';
import { SITE_URL } from '../../../shared/lib/site';
import { CTA_PLACEMENTS, DEFAULT_CTAS, loadCtas, saveCtas } from '../lib/newsletterApi';
import type { CtaPlacement, NewsletterCta, NewsletterCtas as Ctas, NewsletterSignup } from '../lib/newsletterApi';
import './newsletterCtas.css';

/* Newsletter > CTAs do site: cada lugar onde o site pede o e-mail, com prévia, liga/desliga, os textos e quantas
 * inscrições ele trouxe. Salvar grava na API (internal/newsletter/ctas.go), que avisa o site: cada página do blog
 * mostra a mudança na próxima visita (sem o aviso, em até 1 minuto). Campo apagado volta ao texto padrão. */

type Info = { name: string; where: string; page: string; fields: (keyof NewsletterCta)[]; toggle: boolean };

const INFO: Record<CtaPlacement, Info> = {
  topo: {
    name: 'Topo do artigo',
    where: 'Quadro escuro logo abaixo do autor, em todos os artigos. É o primeiro pedido de e-mail que a pessoa vê.',
    page: '/blog',
    fields: ['title', 'text', 'button', 'done'],
    toggle: true,
  },
  artigo: {
    name: 'Fim do artigo',
    where: 'Faixa clara no fim de todos os artigos, depois dos artigos relacionados.',
    page: '/blog',
    fields: ['eyebrow', 'title', 'text', 'button', 'done'],
    toggle: true,
  },
  blog: {
    name: 'Página do blog',
    where: 'Faixa clara no fim da página /blog e das páginas de categoria.',
    page: '/blog',
    fields: ['eyebrow', 'title', 'text', 'button', 'done'],
    toggle: true,
  },
  material: {
    name: 'Banner de material',
    where: 'Formulário dentro do bloco "Material gratuito". Liga em cada artigo, no editor do Blog (botão Material do banner); o título é o do material.',
    page: '/blog',
    fields: ['button', 'done'],
    toggle: false,
  },
};

const LABEL: Record<keyof NewsletterCta, string> = {
  enabled: 'Ligado',
  eyebrow: 'Texto pequeno de cima',
  title: 'Título',
  text: 'Texto',
  button: 'Botão',
  done: 'Mensagem depois da inscrição',
};

const MAX: Partial<Record<keyof NewsletterCta, number>> = { eyebrow: 40, title: 120, text: 300, button: 40, done: 200 };

type Load = { status: 'loading' } | { status: 'error'; error: string } | { status: 'ok' };

type Props = {
  /** todas as inscrições da lista (para contar por lugar) */
  signups: NewsletterSignup[];
  /** sem API: mostra os textos padrão e não salva */
  offline: boolean;
  canEdit: boolean;
};

export function NewsletterCtas({ signups, offline, canEdit }: Props) {
  const [load, setLoad] = useState<Load>(offline ? { status: 'ok' } : { status: 'loading' });
  const [saved, setSaved] = useState<Ctas>(DEFAULT_CTAS);
  const [draft, setDraft] = useState<Ctas>(DEFAULT_CTAS);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (offline) return;
    let live = true;
    loadCtas()
      .then((r) => { if (live) { setSaved(r.ctas); setDraft(r.ctas); setLoad({ status: 'ok' }); } })
      .catch((e: unknown) => { if (live) setLoad({ status: 'error', error: e instanceof Error ? e.message : 'erro' }); });
    return () => { live = false; };
  }, [offline, attempt]);

  /* início da janela de 30 dias: fixado ao abrir a aba */
  const [desde] = useState(() => Date.now() - 30 * 24 * 60 * 60 * 1000);
  const counts = useMemo(() => {
    const out = Object.fromEntries(CTA_PLACEMENTS.map((k) => [k, { total: 0, mes: 0 }])) as Record<CtaPlacement, { total: number; mes: number }>;
    for (const s of signups) {
      const k = (s.placement === 'outro' ? 'blog' : s.placement) as CtaPlacement;
      if (!out[k]) continue;
      out[k].total++;
      if (new Date(s.createdAt).getTime() >= desde) out[k].mes++;
    }
    return out;
  }, [signups, desde]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const set = (k: CtaPlacement, patch: Partial<NewsletterCta>) => {
    setMessage(null);
    setDraft((d) => ({ ...d, [k]: { ...d[k], ...patch } }));
  };

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const r = await saveCtas(draft);
      setSaved(r.ctas);
      setDraft(r.ctas);
      setMessage({ tone: 'ok', text: 'Salvo. O site mostra a mudança na próxima visita de cada página do blog.' });
    } catch (e) {
      setMessage({ tone: 'error', text: e instanceof Error ? e.message : 'Não consegui salvar.' });
    } finally {
      setSaving(false);
    }
  };

  if (load.status === 'loading') return <LoadingState prefix="Lendo" items={['os CTAs do site']} />;
  if (load.status === 'error') return <ErrorBanner title="Não consegui ler os CTAs do site" onRetry={() => setAttempt((n) => n + 1)}>{load.error}</ErrorBanner>;

  const locked = offline || !canEdit;
  const ligados = CTA_PLACEMENTS.filter((k) => draft[k].enabled).length;

  return (
    <div className="cta-admin">
      {offline && <SampleBanner offline>Os CTAs vêm da API, que não está ligada aqui: abaixo estão os textos padrão, e salvar fica desligado.</SampleBanner>}
      {!offline && !canEdit && <div className="notice" role="status"><span>Você pode ver os CTAs; editar pede a permissão de editar o blog.</span></div>}

      <p className="cta-admin-intro text-muted">
        {ligados} de {CTA_PLACEMENTS.length} lugares ligados. Cada inscrição entra na lista da newsletter, com o lugar de onde veio
        (aba Inscritos). Campo apagado volta ao texto padrão.
      </p>

      {CTA_PLACEMENTS.map((k) => {
        const info = INFO[k];
        const c = draft[k];
        const changed = JSON.stringify(c) !== JSON.stringify(saved[k]);
        const isDefault = JSON.stringify(c) === JSON.stringify(DEFAULT_CTAS[k]);
        return (
          <section key={k} className={`cta-card ${c.enabled ? '' : 'is-off'}`} aria-labelledby={`cta-${k}`}>
            <header className="cta-card-head">
              <div className="cta-card-title">
                <h3 id={`cta-${k}`}>{info.name}</h3>
                {info.toggle
                  ? <LabelBadge tone={c.enabled ? 'success' : 'neutral'}>{c.enabled ? 'Ligado' : 'Desligado'}</LabelBadge>
                  : <LabelBadge tone="info">Liga por artigo</LabelBadge>}
                {changed && <LabelBadge tone="warning">Não salvo</LabelBadge>}
              </div>
              <div className="cta-card-actions">
                <a className="btn btn-sm" href={`${SITE_URL}${info.page}`} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Ver no site</a>
                {info.toggle && !locked && <Switch checked={c.enabled} onChange={(v) => set(k, { enabled: v })} label={`${c.enabled ? 'Desligar' : 'Ligar'} ${info.name}`} />}
              </div>
            </header>
            <p className="cta-card-where text-muted">{info.where}</p>

            <div className="cta-card-stats">
              <div><strong>{counts[k].total}</strong><span>inscrições no total</span></div>
              <div><strong>{counts[k].mes}</strong><span>nos últimos 30 dias</span></div>
            </div>

            <div className="cta-card-body">
              <fieldset className="cta-card-fields" disabled={locked}>
                {info.fields.map((f) => (
                  <Field key={f} label={LABEL[f]} hint={MAX[f] ? `${String(c[f]).length}/${MAX[f]}` : undefined}>
                    {f === 'text' || f === 'done'
                      ? <textarea className="input" rows={2} maxLength={MAX[f]} value={String(c[f])} placeholder={String(DEFAULT_CTAS[k][f])} onChange={(e) => set(k, { [f]: e.target.value })} />
                      : <input type="text" className="input" maxLength={MAX[f]} value={String(c[f])} placeholder={String(DEFAULT_CTAS[k][f])} onChange={(e) => set(k, { [f]: e.target.value })} />}
                  </Field>
                ))}
                {!isDefault && !locked && (
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => set(k, { ...DEFAULT_CTAS[k], enabled: c.enabled })}>
                    <RotateCcw size={13} /> Voltar aos textos padrão
                  </button>
                )}
              </fieldset>
              <CtaPreview k={k} c={c} />
            </div>
          </section>
        );
      })}

      {!locked && (
        <div className={`cta-admin-bar ${dirty ? 'is-dirty' : ''}`}>
          {message ? <span className={message.tone === 'error' ? 'text-danger' : 'text-success'} role="status">{message.text}</span>
            : <span className="text-muted">{dirty ? 'Há mudanças não salvas.' : 'Tudo salvo.'}</span>}
          <div className="cta-admin-bar-actions">
            <button type="button" className="btn" disabled={!dirty || saving} onClick={() => { setDraft(saved); setMessage(null); }}>Descartar</button>
            <button type="button" className="btn btn-solid" disabled={!dirty || saving} onClick={() => void save()}>{saving ? 'Salvando…' : 'Salvar'}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Prévia no visual do site (cores e disposição de apps/site/src/app/blog/newsletter.module.css). */
function CtaPreview({ k, c }: { k: CtaPlacement; c: NewsletterCta }) {
  const d = DEFAULT_CTAS[k];
  const v = (f: keyof NewsletterCta) => (String(c[f]).trim() ? String(c[f]) : String(d[f]));
  const form = (
    <div className="cta-pv-form">
      <span className="cta-pv-input">Nome e sobrenome</span>
      <span className="cta-pv-input">voce@empresa.com.br</span>
      <span className="cta-pv-button">{v('button')}</span>
    </div>
  );
  return (
    <div className="cta-pv-wrap" aria-label="Prévia no site">
      <span className="cta-pv-label">Prévia</span>
      {!c.enabled ? (
        <div className="cta-pv-off">Desligado: este CTA não aparece no site.</div>
      ) : k === 'topo' ? (
        <div className="cta-pv cta-pv-compact">
          <p className="cta-pv-title">{v('title')}<small>{v('text')}</small></p>
          {form}
        </div>
      ) : k === 'material' ? (
        <div className="cta-pv cta-pv-material">
          <p className="cta-pv-eyebrow">Material gratuito</p>
          <p className="cta-pv-title">Título do material escolhido no artigo</p>
          {form}
        </div>
      ) : (
        <div className="cta-pv cta-pv-band">
          {v('eyebrow') && <p className="cta-pv-eyebrow">{v('eyebrow')}</p>}
          <p className="cta-pv-title">{v('title')}</p>
          <p className="cta-pv-text">{v('text')}</p>
          {form}
        </div>
      )}
      {c.enabled && <p className="cta-pv-done"><span>Depois de enviar:</span> {v('done')}</p>}
    </div>
  );
}
