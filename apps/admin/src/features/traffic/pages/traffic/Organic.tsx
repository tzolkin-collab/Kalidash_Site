import { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, Check, Copy, ExternalLink, ImageUp, Link2, Plus } from 'lucide-react';
import type { Article } from '../../../../shared/domain';
import { listArticles, uploadImage } from '../../../blog/lib/blog';
import { listMaterials } from '../../../materials/lib/materials';
import type { Material } from '../../../materials/lib/materials';
import { loadProjects, useApiProjects } from '../../../projects/lib/connectSync';
import { projectDestinations } from '../../lib/linkDestinations';
import { SITE_PAGES, archiveLink, createLink, fullUrl, linkInputFor, listLinks, shortLabel, shortUrl } from '../../lib/campaignLinks';
import { campaignForSlug, normalizeUTM } from '../../../../shared/lib/utm';
import { createPlace, useChannels } from '../../lib/places';
import { PAID_PRESETS } from '../../lib/paidPresets';
import { PLACE_MEDIUMS, networkImage, networksOf, placeInput, placeSlug, placeToChannel } from '../../lib/placeRules';
import type { ChannelPreset, OrganicPlace } from '../../lib/placeRules';
import type { CampaignLink } from '../../lib/campaignLinks';
import { FORMATS, archiveCreative, belongsTo, captionWithLink, createCreative, formatLabel, listCreatives, placementTip, savePostUrls } from '../../lib/creatives';
import type { Creative, CreativeFormat } from '../../lib/creatives';
import { formatDate } from '../../../../shared/lib/format';
import { CustomSelect, EmptyState, ErrorBanner, Field, SidePanel } from '../../../../shared/components/ui';
import { Section } from '../../../analytics/components/parts';
import { channelOf, looseLinks } from '../../lib/organicCompare';
import { LoadingState } from '../../../../shared/components/LoadingState';
import { NetworkLogo } from '../../../analytics/components/SourceLogo';
import { providerOfSource } from '../../../analytics/lib/brandLogos';
import { ProviderLogo } from '../../../../shared/components/ProviderLogo';
import { CreativeThumb } from './CreativeThumb';

// Tráfego > Orgânico > Links. Duas formas de divulgar, cada uma com a sua lista:
//   1. Link avulso: um link para um lugar fixo (link da bio, assinatura de e-mail, status do WhatsApp). Nasce aqui e
//      vive aqui; antes não aparecia em tela nenhuma (só somado em Geral), e era o que ninguém entendia (13/12/2026).
//   2. Peça: a arte/vídeo que vai ao ar. O sistema dá um ID a ela e um link curto por lugar onde for publicada.
// Cliques vêm do link curto; leads e inscrições, da API, que casa o lead com o link pelas UTMs (um lead conta num link
// só). A peça soma os links dela (o ID no fim do utm_content diz de quem é o link).

const DEFAULT_CHANNELS = ['ig-bio', 'ig-stories', 'li-post', 'wa-status'];
/** Logo da rede (NetworkLogo) com a foto cadastrada dela. */
const logoOf = (channels: ChannelPreset[], source: string, name: string, size = 20, image?: string) =>
  <NetworkLogo source={source} name={name} image={image} photo={networkImage(channels, source)} size={size} />;
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Erro desconhecido.');

/** Caminho do material como destino: o endereço normal, mais o primeiro código quando o material é por código (o código
 * é a senha; sem ele o material não abre). O /l/ do site junta as UTMs a esse endereço sem tirar o código. */
const materialPath = (m: Material) =>
  m.access === 'CODE' && (m.codes ?? []).length > 0 ? `/materiais/${m.slug}?codigo=${encodeURIComponent(m.codes![0])}` : `/materiais/${m.slug}`;

/**
 * Destinos de um link: o site (padrão: páginas fixas, artigos e materiais publicados) e os projetos conectados. Material
 * entra para a Kalidash medir quantos vieram de cada post para um material específico (Papo site, 16/12/2026). Projeto
 * conectado é o que falta rastrear: o que é do site o próprio site já tagueia, o que vai para fora (a LP de um evento)
 * precisa do link com UTM; a API só aceita o endereço completo se o domínio for de um projeto conectado.
 */
function useDestinations() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [materials, setMaterials] = useState<Material[]>([]);
  const projectsLoad = useApiProjects();
  useEffect(() => {
    listArticles().then((all) => setArticles(all.filter((a) => a.published))).catch(() => setArticles([]));
    listMaterials().then((all) => setMaterials(all.filter((m) => m.published))).catch(() => setMaterials([]));
    // Projetos conectados (Integrações > Projetos): o link pode levar para fora do site, para a LP de um deles.
    if (projectsLoad.status === 'idle') void loadProjects();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const projects = useMemo(() => projectDestinations(projectsLoad.data ?? []), [projectsLoad.data]);
  /** Tema sugerido para o destino escolhido ('' quando não há sugestão). */
  const campaignFor = (value: string) => {
    const page = SITE_PAGES.find((p) => p.path === value);
    if (page) return page.campaign;
    const art = articles.find((a) => `/blog/${a.slug}` === value);
    if (art) return campaignForSlug(art.slug);
    const mat = materials.find((m) => materialPath(m) === value || `/materiais/${m.slug}` === value);
    if (mat) return campaignForSlug(mat.slug);
    return projects.find((p) => p.value === value)?.campaign ?? '';
  };
  const options = (
    <>
      <optgroup label="Site Kalidash">
        {SITE_PAGES.map((p) => <option key={p.path} value={p.path}>{p.label}</option>)}
      </optgroup>
      {articles.length > 0 && (
        <optgroup label="Artigos">
          {articles.map((a) => <option key={a.id} value={`/blog/${a.slug}`}>Artigo: {a.title}</option>)}
        </optgroup>
      )}
      {materials.length > 0 && (
        <optgroup label="Materiais">
          {materials.map((m) => <option key={m.id} value={materialPath(m)}>Material: {m.title}</option>)}
        </optgroup>
      )}
      {projects.length > 0 && (
        <optgroup label="Projetos conectados">
          {projects.map((p) => <option key={p.id} value={p.value}>{p.name} ({p.host}){p.noFunnel ? ' · sem funil, lead não entra' : ''}</option>)}
        </optgroup>
      )}
    </>
  );
  return { campaignFor, options };
}

/** Canal (rede + lugar) de um link do criativo. */
const channelOfLink = (channels: ChannelPreset[], l: CampaignLink, id: string) => channels.find((c) => c.source === l.utm_source && l.utm_content === `${c.content}_${id}`);

async function linkFor(c: Creative, ch: ChannelPreset): Promise<CampaignLink> {
  return createLink({ ...linkInputFor(c.destination, c.campaign, ch, c.id), label: `${c.title} · ${ch.network} (${ch.place})`.slice(0, 160) });
}

export default function Organic() {
  const [creatives, setCreatives] = useState<Creative[] | null>(null);
  const [links, setLinks] = useState<CampaignLink[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<'new' | string | null>(null);
  const { channels, add: addPlace } = useChannels();

  const reload = useCallback(async () => {
    try {
      const [c, l] = await Promise.all([listCreatives(), listLinks()]);
      setCreatives(c);
      setLinks(l);
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }, []);
  useEffect(() => {
    const t = window.setTimeout(() => void reload(), 0);
    return () => window.clearTimeout(t);
  }, [reload]);

  const stats = useMemo(() => new Map((creatives ?? []).map((c) => {
    const mine = links.filter((l) => belongsTo(l.utm_content, c.id));
    const sum = (k: 'clicks' | 'leads' | 'signups') => mine.reduce((n, l) => n + (l[k] ?? 0), 0);
    return [c.id, { links: mine, clicks: sum('clicks'), leads: sum('leads'), signups: sum('signups') }];
  })), [creatives, links]);

  const selected = creatives?.find((c) => c.id === open);
  const addLinks = (more: CampaignLink[]) => setLinks((cur) => [...more.filter((m) => !cur.some((x) => x.id === m.id)), ...cur]);
  // Links que não são de nenhuma peça: a lista que faltava (antes só existiam somados em Geral).
  const loose = useMemo(() => looseLinks(links, creatives ?? []), [links, creatives]);

  return (
    <>
      <div className="tr-toolbar">
        <p>
          Um <strong>link avulso</strong> fica num lugar fixo (link da bio, assinatura de e-mail). Uma <strong>peça</strong> é
          a arte ou o vídeo que vai ao ar e ganha um link por lugar onde for publicada. Nos dois, o clique e o lead voltam para cá.
        </p>
        <span className="tr-actions">
          <button type="button" className="btn" onClick={() => setOpen('new-link')}><Link2 size={14} /> Novo link avulso</button>
          <button type="button" className="btn btn-solid" onClick={() => setOpen('new')}><Plus size={14} /> Nova peça</button>
        </span>
      </div>
      {error && <ErrorBanner title="Não foi possível carregar os links" onRetry={() => void reload()}>{error}</ErrorBanner>}

      {!creatives && !error && <LoadingState items={['os links avulsos', 'as peças', 'os cliques e leads']} />}

      {creatives && (
        <Section title="Links avulsos" note={`${loose.length} ${loose.length === 1 ? 'link' : 'links'} em lugares fixos, sem peça.`}>
          {!loose.length ? (
            <EmptyState title="Nenhum link avulso" action={<button type="button" className="btn btn-solid" onClick={() => setOpen('new-link')}><Link2 size={14} /> Novo link avulso</button>}>
              Use um link avulso para o que fica parado num lugar: o link da bio, a assinatura de e-mail, o status do WhatsApp.
            </EmptyState>
          ) : (
            <LooseLinks links={loose} channels={[...channels, ...PAID_PRESETS]} onUnlink={(id) => setLinks((cur) => cur.filter((x) => x.id !== id))} />
          )}
        </Section>
      )}

      {creatives && !creatives.length && (
        <Section title="Peças" note="A arte ou o vídeo que vai ao ar, com um link por lugar de publicação.">
          <EmptyState title="Nenhuma peça ainda" action={<button type="button" className="btn btn-solid" onClick={() => setOpen('new')}><Plus size={14} /> Nova peça</button>}>
            Ao salvar, a peça ganha um ID e um link curto para cada lugar onde for divulgada.
          </EmptyState>
        </Section>
      )}

      {!!creatives?.length && (
        <Section title="Peças" note={`${creatives.length} ${creatives.length === 1 ? 'peça' : 'peças'}. Abra uma para copiar os links e registrar onde foi publicada.`}>
        <ul className="tr-gallery">
          {creatives.map((c) => {
            const s = stats.get(c.id)!;
            const sources = [...new Set(s.links.map((l) => l.utm_source))];
            return (
              <li key={c.id}>
                <button type="button" className="tr-item" onClick={() => setOpen(c.id)}>
                  <CreativeThumb className="tr-media" creative={c} />
                  <span className="tr-item-body">
                    <strong>{c.title}</strong>
                    <small>{formatLabel(c.format)} · {c.campaign} · <code>{c.id}</code></small>
                    <span className="tr-item-logos">{sources.map((src) => <span key={src}>{logoOf(channels, src, channels.find((ch) => ch.source === src)?.network ?? src)}</span>)}{!sources.length && <small>sem link ainda</small>}</span>
                    <span className="tr-metrics">
                      <span><b>{s.clicks}</b> {s.clicks === 1 ? 'clique' : 'cliques'}</span>
                      <span><b>{s.leads}</b> {s.leads === 1 ? 'lead' : 'leads'}</span>
                      {s.signups > 0 && <span><b>{s.signups}</b> {s.signups === 1 ? 'inscrição' : 'inscrições'}</span>}
                      <span>{c.postUrls.length ? 'publicado' : 'não publicado'}</span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        </Section>
      )}

      {open === 'new-link' && (
        <NewLink
          channels={channels}
          links={links}
          onPlace={addPlace}
          onClose={() => setOpen(null)}
          onCreated={(l) => { addLinks([l]); setOpen(null); }}
        />
      )}
      {open === 'new' && (
        <NewCreative
          channels={channels}
          onPlace={addPlace}
          onClose={() => setOpen(null)}
          onCreated={(c, made) => { setCreatives((cur) => [c, ...(cur ?? [])]); addLinks(made); setOpen(c.id); }}
        />
      )}
      {selected && (
        <CreativePanel
          key={selected.id}
          creative={selected}
          channels={channels}
          onPlace={addPlace}
          links={stats.get(selected.id)!.links}
          leads={stats.get(selected.id)!.leads}
          signups={stats.get(selected.id)!.signups}
          onClose={() => setOpen(null)}
          onLink={(l) => addLinks([l])}
          onUnlink={(id) => setLinks((cur) => cur.filter((x) => x.id !== id))}
          onPosts={(postUrls) => setCreatives((cur) => (cur ?? []).map((c) => (c.id === selected.id ? { ...c, postUrls } : c)))}
          onArchived={() => { setCreatives((cur) => (cur ?? []).filter((c) => c.id !== selected.id)); setOpen(null); }}
        />
      )}
    </>
  );
}

function NewCreative({ channels: all, onPlace, onClose, onCreated }: { channels: ChannelPreset[]; onPlace: (p: OrganicPlace) => void; onClose: () => void; onCreated: (c: Creative, links: CampaignLink[]) => void }) {
  const [newPlace, setNewPlace] = useState(false);
  const dest = useDestinations();
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [format, setFormat] = useState<CreativeFormat>('post');
  const [destination, setDestination] = useState('/diagnostico');
  const [campaign, setCampaign] = useState('diagnostico');
  const [touched, setTouched] = useState(false);
  const [mediaUrl, setMediaUrl] = useState('');
  const [channels, setChannels] = useState<string[]>(DEFAULT_CHANNELS);
  const [busy, setBusy] = useState<'' | 'upload' | 'save'>('');
  const [error, setError] = useState<string | null>(null);

  const pickDestination = (value: string) => {
    setDestination(value);
    if (!touched) setCampaign(dest.campaignFor(value));
  };

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy('upload');
    setError(null);
    try { setMediaUrl(await uploadImage(file)); } catch (e) { setError(`A imagem não subiu: ${errorText(e)} Dá para salvar sem ela.`); } finally { setBusy(''); }
  };

  const ready = !!title.trim() && !!normalizeUTM(campaign) && channels.length > 0;

  const save = async () => {
    setBusy('save');
    setError(null);
    try {
      const c = await createCreative({ title, caption, format, campaign, destination, mediaUrl, postUrls: [] });
      const made: CampaignLink[] = [];
      // Um link que falhar não desfaz o criativo: dá para gerar de novo dentro dele.
      for (const ch of all.filter((x) => channels.includes(x.id))) {
        try { made.push(await linkFor(c, ch)); } catch { /* aparece como "Gerar link" no criativo */ }
      }
      onCreated(c, made);
    } catch (e) {
      setError(errorText(e));
      setBusy('');
    }
  };

  const networks = [...new Set(all.map((c) => c.network))];

  return (
    <SidePanel
      title="Novo criativo orgânico"
      subtitle="O ID e os links são criados ao salvar."
      onClose={onClose}
      footer={<button type="button" className="btn btn-solid" disabled={!ready || busy !== ''} onClick={() => void save()}>{busy === 'save' ? 'Criando…' : 'Salvar e gerar links'}</button>}
    >
      <div className="tr-form">
        {error && <ErrorBanner title="Não deu certo">{error}</ErrorBanner>}
        <Field label="Nome da peça"><input className="input" value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} placeholder="ex.: Reels sobre projetos de IA" /></Field>
        <Field label="Formato">
          <CustomSelect className="select" value={format} onChange={(e) => setFormat(e.target.value as CreativeFormat)} aria-label="Formato">
            {FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </CustomSelect>
        </Field>
        <Field label="Legenda" hint={`${caption.length} de 3000 caracteres`}><textarea className="input" rows={6} maxLength={3000} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="O texto que vai junto com a publicação" /></Field>
        <Field label="Para onde o link leva">
          <CustomSelect className="select" value={destination} onChange={(e) => pickDestination(e.target.value)} aria-label="Página de destino">
            {dest.options}
          </CustomSelect>
        </Field>
        <Field label="Tema" hint={campaign && normalizeUTM(campaign) !== campaign ? `Vai como: ${normalizeUTM(campaign)}` : 'Peças do mesmo tema são comparadas juntas.'}>
          <input className="input" value={campaign} onChange={(e) => { setCampaign(e.target.value); setTouched(true); }} />
        </Field>
        <Field label="Imagem de capa (opcional)" hint="JPG, PNG, GIF ou WebP até 8 MB.">
          <span className="tr-upload">
            <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" disabled={busy !== ''} onChange={(e) => void upload(e.target.files?.[0])} />
            {busy === 'upload' && <span><ImageUp size={14} /> Enviando…</span>}
          </span>
        </Field>
        {mediaUrl && <CreativeThumb className="tr-media" creative={{ mediaUrl, format }} />}
        <fieldset className="tr-channels">
          <legend>Onde vai divulgar</legend>
          {networks.map((n) => (
            <div key={n}>
              <span className="tr-network">{logoOf(all, all.find((c) => c.network === n)!.source, n, 18)}{n}</span>
              {all.filter((c) => c.network === n).map((c) => (
                <label key={c.id}>
                  <input type="checkbox" checked={channels.includes(c.id)} onChange={(e) => setChannels((cur) => (e.target.checked ? [...cur, c.id] : cur.filter((x) => x !== c.id)))} />
                  {c.place}
                </label>
              ))}
            </div>
          ))}
          {newPlace
            ? <NewPlaceForm channels={all} onCancel={() => setNewPlace(false)} onCreated={(p) => { onPlace(p); setChannels((cur) => [...cur, `pl-${p.id}`]); setNewPlace(false); }} />
            : <button type="button" className="link-btn tr-add-place" onClick={() => setNewPlace(true)}><Plus size={13} /> Cadastrar outro lugar</button>}
        </fieldset>
      </div>
    </SidePanel>
  );
}

function CreativePanel({ creative: c, channels, onPlace, links, leads, signups, onClose, onLink, onUnlink, onPosts, onArchived }: {
  creative: Creative; channels: ChannelPreset[]; onPlace: (p: OrganicPlace) => void; links: CampaignLink[]; leads: number; signups: number; onClose: () => void;
  onLink: (l: CampaignLink) => void; onUnlink: (id: string) => void; onPosts: (urls: string[]) => void; onArchived: () => void;
}) {
  const [copied, setCopied] = useState('');
  const [post, setPost] = useState('');
  const [adding, setAdding] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await work(); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied(''), 1600);
    } catch {
      setError('O navegador não deixou copiar. Selecione o link e copie à mão.');
    }
  };
  const missing = channels.filter((ch) => !links.some((l) => channelOfLink(channels, l, c.id)?.id === ch.id));

  return (
    <SidePanel title={c.title} subtitle={`ID ${c.id} · ${formatLabel(c.format)} · tema ${c.campaign}`} onClose={onClose}>
      <div className="tr-form">
        {error && <ErrorBanner title="Não deu certo">{error}</ErrorBanner>}
        <CreativeThumb className="tr-media" creative={c} />
        <p className="tr-metrics tr-metrics-big">
          <span><b>{links.reduce((n, l) => n + l.clicks, 0)}</b> cliques</span>
          <span><b>{leads}</b> {leads === 1 ? 'lead' : 'leads'}</span>
          {signups > 0 && <span><b>{signups}</b> {signups === 1 ? 'inscrição' : 'inscrições'}</span>}
        </p>

        <h3>Links para publicar</h3>
        <ul className="tr-links">
          {links.map((l) => {
            const ch = channelOfLink(channels, l, c.id);
            const tip = ch ? placementTip(ch.id) : '';
            return (
              <li key={l.id}>
                <div className="tr-link-head">
                  {logoOf(channels, l.utm_source, ch?.network ?? l.utm_source, 24, ch?.imageUrl)}
                  <span><strong>{ch ? `${ch.network} · ${ch.place}` : l.label}</strong><code>{shortLabel(l.code)}</code></span>
                  <small>{l.clicks} {l.clicks === 1 ? 'clique' : 'cliques'}</small>
                </div>
                {tip && <p>{tip}</p>}
                <div className="tr-actions">
                  <button type="button" className="btn btn-sm" onClick={() => void copy(l.id, shortUrl(l.code))}>{copied === l.id ? <Check size={12} /> : <Copy size={12} />} {copied === l.id ? 'Copiado' : 'Copiar link'}</button>
                  {c.caption && <button type="button" className="btn btn-sm" onClick={() => void copy(`c${l.id}`, captionWithLink(c.caption, shortUrl(l.code)))}>{copied === `c${l.id}` ? <Check size={12} /> : <Copy size={12} />} {copied === `c${l.id}` ? 'Copiado' : 'Copiar legenda e link'}</button>}
                  <button type="button" className="btn btn-sm" title="Endereço longo com as UTMs, para botão ou e-mail, onde o link curto não cabe" onClick={() => void copy(`f${l.id}`, fullUrl(l))}>{copied === `f${l.id}` ? <Check size={12} /> : <Copy size={12} />} {copied === `f${l.id}` ? 'Copiado' : 'Copiar link completo'}</button>
                  <button type="button" className="link-btn" disabled={busy} title="O link curto passa a levar para a home, sem UTMs" onClick={() => {
                    if (window.confirm(`Desativar ${shortLabel(l.code)}? Quem clicar vai para a home do site, sem contar para esta peça.`)) void run(async () => { await archiveLink(l.id); onUnlink(l.id); });
                  }}>desativar</button>
                </div>
              </li>
            );
          })}
        </ul>
        {adding === NEW_PLACE ? (
          <NewPlaceForm
            channels={channels}
            onCancel={() => setAdding('')}
            onCreated={(p) => void run(async () => {
              onPlace(p);
              setAdding('');
              onLink(await linkFor(c, placeToChannel(p)));
            })}
          />
        ) : (
          <div className="tr-row">
            <CustomSelect className="select" value={adding} onChange={(e) => setAdding(e.target.value)} aria-label="Outro lugar de publicação">
              <option value="">Outro lugar…</option>
              {missing.map((ch) => <option key={ch.id} value={ch.id}>{ch.network} · {ch.place}</option>)}
              <option value={NEW_PLACE}>+ Cadastrar novo lugar</option>
            </CustomSelect>
            <button type="button" className="btn" disabled={!adding || busy} onClick={() => void run(async () => { onLink(await linkFor(c, missing.find((m) => m.id === adding)!)); setAdding(''); })}>Gerar link</button>
          </div>
        )}

        <h3>Publicações</h3>
        {c.postUrls.length === 0 && <p className="tr-hint">Depois de publicar, cole aqui o endereço do post.</p>}
        <ul className="tr-posts">
          {c.postUrls.map((u) => (
            <li key={u}>
              <a href={u} target="_blank" rel="noreferrer">{u.replace(/^https?:\/\/(www\.)?/, '')} <ExternalLink size={12} /></a>
              <button type="button" className="link-btn" disabled={busy} onClick={() => void run(async () => { const next = c.postUrls.filter((x) => x !== u); await savePostUrls(c.id, next); onPosts(next); })}>remover</button>
            </li>
          ))}
        </ul>
        <div className="tr-row">
          <input className="input" type="url" value={post} onChange={(e) => setPost(e.target.value)} placeholder="https://www.instagram.com/p/…" aria-label="Endereço da publicação" />
          <button type="button" className="btn" disabled={!post.trim() || busy} onClick={() => void run(async () => { const next = [...new Set([...c.postUrls, post.trim()])]; await savePostUrls(c.id, next); onPosts(next); setPost(''); })}>Guardar</button>
        </div>

        {c.caption && (<><h3>Legenda</h3><p className="tr-caption">{c.caption}</p></>)}
        <p className="tr-hint">Criado por {c.createdBy || 'alguém da equipe'}{c.createdAt ? ` em ${formatDate(c.createdAt)}` : ''}. Leva para <code>{c.destination}</code>.</p>
        <button
          type="button" className="btn btn-danger" disabled={busy}
          onClick={() => { if (window.confirm(`Arquivar "${c.title}"? Os links já publicados continuam funcionando.`)) void run(async () => { await archiveCreative(c.id); onArchived(); }); }}
        >
          <Archive size={14} /> Arquivar criativo
        </button>
      </div>
    </SidePanel>
  );
}

const NEW_PLACE = '__novo';

/** Cadastro de um lugar de divulgação: rede (uma da lista ou nova), nome do lugar e tipo. Foto só para rede que ainda
 *  não tem logo (rede nova, ou cadastrada antes sem foto): ela vira o ícone da rede nos links e no Geral. Redes com
 *  marca (Instagram, LinkedIn…) ou com foto já cadastrada usam o que já existe. */
function NewPlaceForm({ channels, onCancel, onCreated }: { channels: ChannelPreset[]; onCancel: () => void; onCreated: (p: OrganicPlace) => void }) {
  const networks = networksOf(channels);
  const [network, setNetwork] = useState(networks[0]?.source ?? NEW_PLACE);
  const [networkName, setNetworkName] = useState('');
  const [place, setPlace] = useState('');
  const [medium, setMedium] = useState(channels.find((c) => c.source === network)?.medium ?? 'social');
  const [imageUrl, setImageUrl] = useState('');
  const [busy, setBusy] = useState<'' | 'upload' | 'save'>('');
  const [error, setError] = useState<string | null>(null);

  const isNew = network === NEW_PLACE;
  const net = isNew ? { name: networkName } : networks.find((n) => n.source === network)!;
  const taken = !isNew && channels.some((c) => c.source === network && c.content === placeSlug(place));
  const logo = isNew ? undefined : providerOfSource(network) ? 'marca' : networkImage(channels, network);
  const needsPhoto = !logo;
  const ready = !!net.name.trim() && !!placeSlug(isNew ? networkName : net.name) && !!placeSlug(place) && !taken;

  const pickNetwork = (v: string) => {
    setNetwork(v);
    setMedium(channels.find((c) => c.source === v)?.medium ?? 'social');
  };
  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy('upload');
    setError(null);
    try { setImageUrl(await uploadImage(file)); } catch (e) { setError(`A foto não subiu: ${errorText(e)}`); } finally { setBusy(''); }
  };
  const save = async () => {
    setBusy('save');
    setError(null);
    try { onCreated(await createPlace(placeInput(net, place, medium, needsPhoto ? imageUrl : ''))); } catch (e) { setError(errorText(e)); setBusy(''); }
  };

  return (
    <div className="tr-newplace" role="group" aria-label="Novo lugar de divulgação">
      <h4>Novo lugar</h4>
      {error && <ErrorBanner title="Não deu certo">{error}</ErrorBanner>}
      <Field label="Rede">
        <CustomSelect className="select" value={network} onChange={(e) => pickNetwork(e.target.value)} aria-label="Rede">
          {networks.map((n) => <option key={n.source} value={n.source}>{n.name}</option>)}
          <option value={NEW_PLACE}>Outra rede…</option>
        </CustomSelect>
        {!needsPhoto && <span className="tr-hint tr-net-logo">{logoOf(channels, network, net.name, 18)} Usa o logo de {net.name}.</span>}
      </Field>
      {isNew && (
        <Field label="Nome da rede" hint={networkName && placeSlug(networkName) ? `Vai como utm_source: ${placeSlug(networkName)}` : 'Ex.: Telegram, Parceiro X, Discord'}>
          <input className="input" value={networkName} maxLength={60} onChange={(e) => setNetworkName(e.target.value)} />
        </Field>
      )}
      <Field label="Nome do lugar" hint={taken ? 'Esse lugar já existe nesta rede.' : place && placeSlug(place) ? `Vai como utm_content: ${placeSlug(place)}_<ID da peça>` : 'Ex.: Grupo VIP, Close friends, Newsletter do parceiro'}>
        <input className="input" value={place} maxLength={80} onChange={(e) => setPlace(e.target.value)} />
      </Field>
      <Field label="Tipo">
        <CustomSelect className="select" value={medium} onChange={(e) => setMedium(e.target.value)} aria-label="Tipo">
          {PLACE_MEDIUMS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </CustomSelect>
      </Field>
      {needsPhoto && (
        <Field label="Foto da rede" hint="Vira o ícone da rede nos links e no Geral. JPG, PNG ou WebP até 8 MB.">
          <span className="tr-upload">
            {imageUrl && <ProviderLogo name={net.name || 'Rede'} logoUri={imageUrl} size={36} />}
            <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" disabled={busy !== ''} onChange={(e) => void upload(e.target.files?.[0])} />
            {busy === 'upload' && <span><ImageUp size={14} /> Enviando…</span>}
          </span>
        </Field>
      )}
      <div className="tr-actions">
        <button type="button" className="btn btn-solid" disabled={!ready || busy !== ''} onClick={() => void save()}>{busy === 'save' ? 'Cadastrando…' : 'Cadastrar lugar'}</button>
        <button type="button" className="btn" disabled={busy === 'save'} onClick={onCancel}>Cancelar</button>
      </div>
    </div>
  );
}

/**
 * Os links avulsos, um por linha: de onde é (rede · lugar), para onde leva, quanto trouxe e os botões de copiar.
 * Sem ID de peça no utm_content, então o link é o próprio dono dos cliques e dos leads.
 */
function LooseLinks({ links, channels, onUnlink }: { links: CampaignLink[]; channels: ChannelPreset[]; onUnlink: (id: string) => void }) {
  const [copied, setCopied] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied(''), 1600);
    } catch {
      setError('O navegador não deixou copiar. Selecione o link e copie à mão.');
    }
  };
  const disable = (l: CampaignLink) => {
    if (!window.confirm(`Desativar ${shortLabel(l.code)}? Quem clicar vai para a home do site, sem contar aqui.`)) return;
    setBusy(true);
    setError(null);
    archiveLink(l.id).then(() => onUnlink(l.id)).catch((e: unknown) => setError(errorText(e))).finally(() => setBusy(false));
  };

  return (
    <>
      {error && <ErrorBanner title="Não deu certo">{error}</ErrorBanner>}
      <ul className="tr-links">
        {links.map((l) => {
          const { network, place } = channelOf(channels, l);
          const ch = channels.find((c) => c.source === l.utm_source && c.content === l.utm_content);
          return (
            <li key={l.id}>
              <div className="tr-link-head">
                {logoOf(channels, l.utm_source, network, 24, ch?.imageUrl)}
                <span><strong>{l.label || `${network} · ${place}`}</strong><code>{shortLabel(l.code)}</code></span>
                <small>
                  {l.clicks} {l.clicks === 1 ? 'clique' : 'cliques'}
                  {!!l.leads && ` · ${l.leads} ${l.leads === 1 ? 'lead' : 'leads'}`}
                  {!!l.signups && ` · ${l.signups} ${l.signups === 1 ? 'inscrição' : 'inscrições'}`}
                </small>
              </div>
              <p>{network} · {place} → <code>{l.destination}</code> · tema <code>{l.utm_campaign}</code></p>
              <div className="tr-actions">
                <button type="button" className="btn btn-sm" onClick={() => void copy(l.id, shortUrl(l.code))}>{copied === l.id ? <Check size={12} /> : <Copy size={12} />} {copied === l.id ? 'Copiado' : 'Copiar link'}</button>
                <button type="button" className="btn btn-sm" title="Endereço longo com as UTMs, para botão ou e-mail, onde o link curto não cabe" onClick={() => void copy(`f${l.id}`, fullUrl(l))}>{copied === `f${l.id}` ? <Check size={12} /> : <Copy size={12} />} {copied === `f${l.id}` ? 'Copiado' : 'Copiar link completo'}</button>
                <button type="button" className="link-btn" disabled={busy} title="O link curto passa a levar para a home, sem UTMs" onClick={() => disable(l)}>desativar</button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/**
 * Novo link avulso: o lugar fixo onde ele vai ficar (link da bio, assinatura de e-mail…), para onde leva e o tema.
 * Sem ID de peça no utm_content — é isso que o mantém fora das peças (`looseLinks`) e faz o clique contar para ele.
 */
function NewLink({ channels: places, links, onPlace, onClose, onCreated }: {
  channels: ChannelPreset[]; links: CampaignLink[]; onPlace: (p: OrganicPlace) => void; onClose: () => void; onCreated: (l: CampaignLink) => void;
}) {
  const [newPlace, setNewPlace] = useState(false);
  const all = useMemo(() => [...places, ...PAID_PRESETS], [places]);
  const dest = useDestinations();
  const [channel, setChannel] = useState(all[0]?.id ?? '');
  const [destination, setDestination] = useState('/diagnostico');
  const [campaign, setCampaign] = useState('diagnostico');
  const [touched, setTouched] = useState(false);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pickDestination = (value: string) => {
    setDestination(value);
    if (!touched) setCampaign(dest.campaignFor(value));
  };

  const ch =all.find((c) => c.id === channel);
  // Peça vazia: o utm_content fica só com o lugar, sem o ID de nenhuma peça.
  const input = ch ? linkInputFor(destination, campaign, ch, '') : null;
  // Mesmo lugar, mesmo meio, mesmo destino e mesmo tema já viraram um link: criar outro racharia os cliques entre os dois.
  const twin = input && links.find((l) => l.utm_source === input.utm_source && l.utm_medium === input.utm_medium && l.utm_content === input.utm_content
    && l.utm_campaign === input.utm_campaign && l.destination === input.destination);
  const ready = !!input && !!normalizeUTM(campaign) && !twin && !busy;

  const save = async () => {
    if (!input) return;
    setBusy(true);
    setError(null);
    try {
      onCreated(await createLink({ ...input, label: (label.trim() || input.label).slice(0, 160) }));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  const networks = [...new Set(all.map((c) => c.network))];

  return (
    <SidePanel
      title="Novo link avulso"
      subtitle="Para um lugar fixo: o link da bio, a assinatura de e-mail, o status do WhatsApp."
      onClose={onClose}
      footer={<button type="button" className="btn btn-solid" disabled={!ready} onClick={() => void save()}>{busy ? 'Criando…' : 'Criar link'}</button>}
    >
      <div className="tr-form">
        {error && <ErrorBanner title="Não deu certo">{error}</ErrorBanner>}
        <Field label="Onde o link vai ficar">
          <CustomSelect className="select" value={channel} onChange={(e) => setChannel(e.target.value)} aria-label="Lugar do link">
            {networks.map((n) => (
              <optgroup key={n} label={n}>
                {all.filter((c) => c.network === n).map((c) => <option key={c.id} value={c.id}>{c.place}</option>)}
              </optgroup>
            ))}
          </CustomSelect>
          {ch && <span className="tr-hint tr-net-logo">{logoOf(all, ch.source, ch.network, 18, ch.imageUrl)} {ch.network} · {ch.place}</span>}
        </Field>
        {newPlace
          ? <NewPlaceForm channels={places} onCancel={() => setNewPlace(false)} onCreated={(p) => { onPlace(p); setChannel(`pl-${p.id}`); setNewPlace(false); }} />
          : <button type="button" className="link-btn tr-add-place" onClick={() => setNewPlace(true)}><Plus size={13} /> Cadastrar outro lugar</button>}
        <Field label="Para onde o link leva">
          <CustomSelect className="select" value={destination} onChange={(e) => pickDestination(e.target.value)} aria-label="Página de destino">
            {dest.options}
          </CustomSelect>
        </Field>
        <Field label="Tema" hint={campaign && normalizeUTM(campaign) !== campaign ? `Vai como: ${normalizeUTM(campaign)}` : 'Links do mesmo tema são comparados juntos.'}>
          <input className="input" value={campaign} onChange={(e) => { setCampaign(e.target.value); setTouched(true); }} />
        </Field>
        <Field label="Nome do link (opcional)" hint={input ? `Sem nome, fica "${input.label}".` : undefined}>
          <input className="input" value={label} maxLength={160} onChange={(e) => setLabel(e.target.value)} placeholder="ex.: Link da bio do Instagram" />
        </Field>
        {twin && <ErrorBanner title="Esse link já existe">Já há um link deste lugar para esta página com o mesmo tema ({shortLabel(twin.code)}). Use ele, ou mude o tema, para os cliques não se dividirem em dois.</ErrorBanner>}
        {input && !twin && <p className="tr-hint">Vai gravar: <code>{fullUrl(input)}</code></p>}
      </div>
    </SidePanel>
  );
}
