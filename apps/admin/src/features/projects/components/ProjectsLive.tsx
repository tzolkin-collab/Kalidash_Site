import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Copy, ExternalLink, Pencil, Plus, RotateCcw, Trash2, TriangleAlert, Unplug } from 'lucide-react';
import { pushErro } from '../../../shared/lib/notify';
import { useCan } from '../../access/lib/permissions';
import { activePipelines } from '../../workflow/lib/stages';
import { useStore } from '../../../shared/lib/store';
import { pipelinesStore } from '../../workflow/mocks/pipelines';
import { LEAD_FIELDS, createForm, createProject, deleteForm, disconnectProject, loadProjects, updateForm, updateProject, useApiProjects } from '../lib/connectSync';
import type { ApiProject, FormInput, LeadField, ProjectInput, TrackedForm } from '../lib/connectSync';
import { loadTokens, useTokens } from '../../access/lib/accessSync';
import { ago } from '../../access/lib/scopes';
import { CustomSelect, EmptyState, Field, PopupDialog, SidePanel, Tabs } from '../../../shared/components/ui';
import { TokensTab } from '../../access/components/Access';
import { StatusBadge } from '../../../shared/components/badges';
import { ProviderLogo } from '../../../shared/components/ProviderLogo';
import { SiteLogo } from '../../analytics/components/SourceLogo';
import { accountDomain } from '../../analytics/lib/brandLogos';
import { SITE_PROJECT_ID, projectStatus, shortUrl } from '../lib/projectStatus';
import type { ProjectStep } from '../lib/projectStatus';

// Projetos conectados com a API ligada (CRM_API=1 e AUTH_API=1): o que aparece aqui está gravado no servidor.
// Projeto = uma LP/site da Kalidash; formulários rastreados = quais formulários o connect.js observa; as chaves
// (kld_live_/kld_test_) são os tokens de API do WP1.1, emitidos na aba Chaves de API (mesmo componente de Configurações).

type Tab = 'projects' | 'integrations' | 'keys';

const number = (n: number) => n.toLocaleString('pt-BR');
const safeOrigin = (raw: string) => { try { return new URL(raw).origin; } catch { return raw; } };
const FIELD_LABEL: Record<LeadField, string> = { nome: 'Nome', email: 'E-mail', telefone: 'Telefone', empresa: 'Empresa', cargo: 'Cargo', interesse: 'Interesse', mensagem: 'Mensagem' };

const STEP_LABEL: Record<ProjectStep, string> = { pipeline: 'Escolher funil', key: 'Emitir chave', form: 'Adicionar formulário' };

export default function ProjectsLive() {
  const can = useCan();
  const projects = useApiProjects();
  const tokens = useTokens();
  const [tab, setTab] = useState<Tab>('projects');

  useEffect(() => { if (can.manageKeys) { void loadProjects(); void loadTokens(); } }, [can.manageKeys]);

  if (!can.manageKeys) return <EmptyState title="Sem permissão para projetos">Só quem tem a permissão keys:manage (Admin e Gerente por padrão) gerencia projetos conectados e chaves de API.</EmptyState>;

  const keys = tokens.data?.filter((t) => t.status === 'ACTIVE' && t.projectId).length;
  return (
    <>
      <Tabs
        tabs={[{ id: 'projects' as Tab, label: 'Projetos', count: projects.data?.length }, { id: 'integrations' as Tab, label: 'Integrações' }, { id: 'keys' as Tab, label: 'Chaves de API', count: keys }]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'projects' && <ProjectsPane goKeys={() => setTab('keys')} />}
      {tab === 'integrations' && <IntegrationsPane />}
      {tab === 'keys' && <TokensTab />}
    </>
  );
}

function ProjectsPane({ goKeys }: { goKeys: () => void }) {
  const projects = useApiProjects();
  const tokens = useTokens();
  const [pipelines] = useStore(pipelinesStore);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<ApiProject | 'new' | null>(null);
  const [formOf, setFormOf] = useState<{ project: ApiProject; form: TrackedForm | null } | null>(null);
  const [unplug, setUnplug] = useState<ApiProject | null>(null);
  const [removing, setRemoving] = useState<{ project: ApiProject; form: TrackedForm } | null>(null);

  const list = projects.data;
  // null: ainda não mexeu; com um projeto só, ele já abre. '': fechou tudo.
  const current = open ?? (list?.length === 1 ? list[0].id : '');

  if (projects.status === 'error' && !list) {
    return (
      <div className="acc-error" role="alert">
        <TriangleAlert size={18} />
        <div><strong>Não foi possível carregar os projetos.</strong><span>{projects.error}</span></div>
        <button type="button" className="btn" onClick={() => void loadProjects()}><RotateCcw size={14} /> Tentar de novo</button>
      </div>
    );
  }
  if (!list) return <div className="acc-skeleton" aria-busy="true" aria-label="Carregando">{[92, 81, 70].map((w) => <span key={w} style={{ width: `${w}%` }} />)}</div>;

  const pipeOf = (p: ApiProject) => pipelines.find((x) => x.id === p.pipelineId);
  const stageName = (p: ApiProject) => pipeOf(p)?.stages.find((s) => s.id === p.stageId)?.name ?? p.stageId ?? '';
  const keysOf = (p: ApiProject) => tokens.data?.filter((t) => t.projectId === p.id && t.status === 'ACTIVE');

  const confirmUnplug = async () => {
    if (!unplug) return;
    const res = await disconnectProject(unplug.id);
    if ('error' in res) pushErro('Não foi possível desconectar o projeto', res.error);
    setUnplug(null);
  };
  const confirmRemove = async () => {
    if (!removing) return;
    const res = await deleteForm(removing.project.id, removing.form.id);
    if ('error' in res) pushErro('Não foi possível remover o formulário', res.error);
    setRemoving(null);
  };
  const doStep = (p: ApiProject, step: ProjectStep) => {
    if (step === 'key') goKeys();
    else if (step === 'form') setFormOf({ project: p, form: null });
    else setEditing(p);
  };

  return (
    <>
      <div className="pane-head">
        <p className="section-sub" style={{ margin: 0 }}>Cada envio de formulário vira um lead no funil do projeto.</p>
        <button type="button" className="btn btn-solid" onClick={() => setEditing('new')}><Plus size={14} /> Conectar projeto</button>
      </div>

      {list.length === 0 ? (
        <EmptyState title="Nenhum projeto conectado" action={<button type="button" className="btn btn-solid" onClick={() => setEditing('new')}><Plus size={14} /> Conectar o primeiro projeto</button>}>
          Conecte a LP ou o site, cadastre o formulário e emita uma chave do snippet. Os envios aparecem em Leads.
        </EmptyState>
      ) : (
        <div className="cp-list">
          <div className="cp-cols" aria-hidden="true"><span>Projeto</span><span>Leads entram em</span><span className="cp-num">Envios</span><span>Último envio</span><span>Situação</span><span /></div>
          {list.map((p) => {
            const expanded = current === p.id;
            const keys = keysOf(p);
            const status = projectStatus(p, keys);
            const isSite = p.id === SITE_PROJECT_ID;
            const pipe = pipeOf(p);
            return (
              <article key={p.id} className="cp-item" data-open={expanded || undefined}>
                <button type="button" className="cp-row" onClick={() => setOpen(expanded ? '' : p.id)} aria-expanded={expanded}>
                  <span className="cp-name">
                    {isSite ? <SiteLogo size={32} /> : <ProviderLogo name={p.name} domain={accountDomain(p.url)} size={32} />}
                    <span className="cell-stack"><span className="cell-primary">{p.name}</span><span className="cp-url">{shortUrl(p.url)}</span></span>
                  </span>
                  <span className="cp-dest">{p.pipelineId ? <>{pipe?.name ?? p.pipelineId}{stageName(p) && <span className="text-muted"> › {stageName(p)}</span>}</> : <span className="text-muted">Nenhum funil</span>}</span>
                  <span className="cp-num"><span className="cp-cap">Envios </span>{number(p.submissions)}</span>
                  <span className="cp-last">{p.lastSubmissionAt ? ago(p.lastSubmissionAt) : 'Nenhum ainda'}</span>
                  <span className="cp-status"><StatusBadge tone={status.tone}>{status.label}</StatusBadge></span>
                  <ChevronDown size={16} className="cp-chevron" aria-hidden="true" />
                </button>
                {expanded && (
                  <div className="cp-body">
                    {status.hint && (
                      <div className="cp-next" data-tone={status.tone}>
                        <span>{status.hint}</span>
                        {status.step && <button type="button" className="btn btn-sm" onClick={() => doStep(p, status.step!)}>{STEP_LABEL[status.step]}</button>}
                      </div>
                    )}
                    <div className="cp-cols-body">
                      <section>
                        <div className="cp-sec-head">
                          <h3>Formulários</h3>
                          {!isSite && <button type="button" className="btn btn-sm" onClick={() => setFormOf({ project: p, form: null })}><Plus size={12} /> Adicionar</button>}
                        </div>
                        {isSite && p.forms.length === 0 ? (
                          <p className="cp-empty">Os formulários do site (Diagnóstico, Materiais e Newsletter) já entram sozinhos, sem chave nem seletor. <a className="link-inline" href="#/formularios">Ver formulários</a></p>
                        ) : p.forms.length === 0 ? (
                          <p className="cp-empty">Nenhum formulário cadastrado.</p>
                        ) : (
                          <ul className="cp-forms">
                            {p.forms.map((f) => {
                              const mapped = Object.keys(f.fields).map((x) => FIELD_LABEL[x as LeadField] ?? x);
                              return (
                                <li key={f.id}>
                                  <div className="cell-stack">
                                    <span className="cell-primary">{f.name}</span>
                                    <span className="cp-form-meta"><code className="mono">{f.selector}</code><span>{mapped.length ? `Campos: ${mapped.join(', ')}` : 'Campos automáticos'}</span></span>
                                  </div>
                                  <span className="cp-form-count">{number(f.submissions)} {f.submissions === 1 ? 'envio' : 'envios'}</span>
                                  <div className="row-actions">
                                    <button type="button" className="icon-btn bare" onClick={() => setFormOf({ project: p, form: f })} aria-label={`Editar ${f.name}`} title="Editar"><Pencil size={14} /></button>
                                    <button type="button" className="icon-btn bare" onClick={() => setRemoving({ project: p, form: f })} aria-label={`Remover ${f.name}`} title="Remover"><Trash2 size={14} /></button>
                                  </div>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </section>
                      <section>
                        <div className="cp-sec-head"><h3>Detalhes</h3><a className="link-inline" href={p.url} target="_blank" rel="noreferrer noopener">Abrir site <ExternalLink size={11} /></a></div>
                        <dl className="cp-details">
                          <dt>Fonte do lead</dt><dd>{p.sourceName}</dd>
                          {!isSite && <><dt>Chaves ativas</dt><dd>{!keys ? 'Não carregaram' : keys.length ? keys.map((t) => `${t.name}${t.env === 'test' ? ' (teste)' : ''}`).join(', ') : 'Nenhuma'} <button type="button" className="acc-link" onClick={goKeys}>Gerenciar</button></dd></>}
                          <dt>Origens aceitas</dt><dd>{[...new Set([safeOrigin(p.url), ...p.origins])].filter(Boolean).map((o) => <span key={o} className="cp-origin">{o}</span>)}</dd>
                          <dt>Conversões</dt><dd>{p.mediaConversions ? 'Enviadas à Meta e ao GA4' : isSite ? 'Pelo próprio site' : 'Não enviadas'}</dd>
                          {p.stack && <><dt>Stack</dt><dd>{p.stack}</dd></>}
                          {p.description && <><dt>Descrição</dt><dd>{p.description}</dd></>}
                        </dl>
                        <div className="row-actions cp-actions">
                          <button type="button" className="btn btn-sm" onClick={() => setEditing(p)}><Pencil size={12} /> Editar projeto</button>
                          <button type="button" className="btn btn-sm btn-ghost btn-danger" onClick={() => setUnplug(p)}><Unplug size={12} /> Desconectar</button>
                        </div>
                      </section>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {editing && <ProjectPanel project={editing === 'new' ? null : editing} pipelines={activePipelines(pipelines)} onClose={() => setEditing(null)} onSaved={(p) => { setOpen(p.id); setEditing(null); }} />}
      {formOf && <FormPanel project={formOf.project} form={formOf.form} onClose={() => setFormOf(null)} />}
      {unplug && (
        <PopupDialog
          eyebrow="DESCONECTAR PROJETO"
          tone="danger"
          title={`Desconectar “${unplug.name}”?`}
          description="O connect.js e as chaves deste projeto deixam de aceitar envios na hora. Os leads que já chegaram ficam. As chaves continuam na lista: revogue em Chaves de API."
          onClose={() => setUnplug(null)}
          footer={<><button type="button" className="btn" onClick={() => setUnplug(null)}>Cancelar</button><button type="button" className="btn btn-solid acc-btn-danger" onClick={() => void confirmUnplug()}>Desconectar agora</button></>}
        />
      )}
      {removing && (
        <PopupDialog
          eyebrow="REMOVER FORMULÁRIO"
          tone="danger"
          title={`Remover “${removing.form.name}”?`}
          description="O connect.js para de observar este formulário e os próximos envios dele deixam de virar lead. Os leads que já chegaram ficam."
          onClose={() => setRemoving(null)}
          footer={<><button type="button" className="btn" onClick={() => setRemoving(null)}>Cancelar</button><button type="button" className="btn btn-solid acc-btn-danger" onClick={() => void confirmRemove()}>Remover</button></>}
        />
      )}
    </>
  );
}

function ProjectPanel({ project, pipelines, onClose, onSaved }: { project: ApiProject | null; pipelines: ReturnType<typeof activePipelines>; onClose: () => void; onSaved: (p: ApiProject) => void }) {
  const firstWith = pipelines.find((p) => p.stages.some((s) => s.kind === 'LEAD'));
  const [name, setName] = useState(project?.name ?? '');
  const [url, setUrl] = useState(project?.url ?? 'https://');
  const [stack, setStack] = useState(project?.stack ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  const [pipelineId, setPipelineId] = useState(project?.pipelineId ?? firstWith?.id ?? '');
  const leadStages = useMemo(() => pipelines.find((p) => p.id === pipelineId)?.stages.filter((s) => s.kind === 'LEAD') ?? [], [pipelines, pipelineId]);
  const [stageId, setStageId] = useState(project?.stageId ?? leadStages[0]?.id ?? '');
  const [sourceName, setSourceName] = useState(project?.sourceName ?? '');
  const [origins, setOrigins] = useState((project?.origins ?? []).join('\n'));
  const [mediaConversions, setMediaConversions] = useState(project?.mediaConversions ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const urlOk = /^https?:\/\/[^\s/]+\.[^\s/]+|^https?:\/\/localhost/.test(url);
  const stage = leadStages.some((s) => s.id === stageId) ? stageId : leadStages[0]?.id ?? '';
  const ready = name.trim() && urlOk && pipelineId && stage && !busy;

  const save = async () => {
    setBusy(true);
    setError(null);
    const input: ProjectInput = { name: name.trim(), url: url.trim(), stack: stack.trim(), description: description.trim(), pipelineId, stageId: stage, sourceName: sourceName.trim() || name.trim(), origins: origins.split(/\s+/).filter(Boolean), mediaConversions };
    const res = project ? await updateProject(project.id, input) : await createProject(input);
    setBusy(false);
    if ('error' in res) setError(res.error);
    else onSaved(res.data);
  };

  return (
    <SidePanel
      title={project ? 'Editar projeto' : 'Conectar projeto'}
      subtitle="Depois de salvar, cadastre o formulário e emita uma chave do snippet."
      onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><button type="button" className="btn btn-solid" disabled={!ready} onClick={() => void save()}>{busy ? 'Salvando…' : project ? 'Salvar' : 'Conectar'}</button></>}
    >
      <div className="form-stack">
        <Field label="Nome do projeto"><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
        <Field label="URL" hint={url && !urlOk ? 'Informe o endereço completo, com https://.' : 'Só envios vindos deste endereço (Origin) são aceitos.'}><input className="input" value={url} onChange={(e) => setUrl(e.target.value)} /></Field>
        <div className="form-grid">
          <Field label="Funil dos leads"><CustomSelect className="select" value={pipelineId} onChange={(e) => setPipelineId(e.target.value)} aria-label="Funil">{pipelines.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</CustomSelect></Field>
          <Field label="Coluna de entrada" hint={leadStages.length === 0 ? 'Este funil não tem coluna de leads.' : undefined}><CustomSelect className="select" value={stage} onChange={(e) => setStageId(e.target.value)} aria-label="Coluna">{leadStages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</CustomSelect></Field>
        </div>
        <Field label="Fonte do lead" hint="Aparece no lead como origem inbound. Vazio: o nome do projeto."><input className="input" value={sourceName} onChange={(e) => setSourceName(e.target.value)} placeholder={name || 'Nome do projeto'} /></Field>
        <Field label="Conversões de mídia" hint="Ligue só para LPs do próprio Kalidash: cada lead vira conversão no Pixel e no GA4 do Kalidash (Lead, qualificado e ganho). Projeto de cliente com pixel próprio fica desligado.">
          <label className="text-sm" style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={mediaConversions} onChange={(e) => setMediaConversions(e.target.checked)} /> Enviar conversões para a Meta e o GA4 do Kalidash</label>
        </Field>
        <Field label="Outras origens aceitas" hint="Uma por linha, só esquema e domínio. Ex.: https://www.exemplo.com.br ou https://*.vercel.app"><textarea className="textarea" value={origins} onChange={(e) => setOrigins(e.target.value)} rows={3} /></Field>
        <Field label="Stack"><input className="input" value={stack} onChange={(e) => setStack(e.target.value)} placeholder="Ex.: WordPress, Next.js, HTML estático" /></Field>
        <Field label="Descrição (SEO)"><textarea className="textarea" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        {error && <div className="acc-error" role="alert"><TriangleAlert size={16} /><div><strong>Não foi possível salvar.</strong><span>{error}</span></div></div>}
      </div>
    </SidePanel>
  );
}

function FormPanel({ project, form, onClose }: { project: ApiProject; form: TrackedForm | null; onClose: () => void }) {
  const [name, setName] = useState(form?.name ?? '');
  const [selector, setSelector] = useState(form?.selector ?? '');
  const [consent, setConsent] = useState(form?.consentSelector ?? '');
  const [fields, setFields] = useState<Partial<Record<LeadField, string>>>(form?.fields ?? {});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    const input: FormInput = { name: name.trim(), selector: selector.trim(), consentSelector: consent.trim(), fields: Object.fromEntries(Object.entries(fields).filter(([, v]) => v?.trim()).map(([k, v]) => [k, v!.trim()])) };
    const res = form ? await updateForm(project.id, form.id, input) : await createForm(project.id, input);
    setBusy(false);
    if ('error' in res) setError(res.error);
    else onClose();
  };

  return (
    <SidePanel
      title={form ? 'Editar formulário' : 'Adicionar formulário'}
      subtitle={`Projeto ${project.name}. O connect.js só observa os formulários cadastrados aqui.`}
      onClose={onClose}
      footer={<><button type="button" className="btn" onClick={onClose}>Cancelar</button><button type="button" className="btn btn-solid" disabled={!name.trim() || !selector.trim() || busy} onClick={() => void save()}>{busy ? 'Salvando…' : 'Salvar'}</button></>}
    >
      <div className="form-stack">
        <Field label="Nome"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Fale conosco" autoFocus /></Field>
        <Field label="Seletor CSS do formulário" hint="Ex.: #form-contato ou form.contact. Vale também para formulários criados depois (modais)."><input className="input mono" value={selector} onChange={(e) => setSelector(e.target.value)} placeholder="#form-contato" /></Field>
        <fieldset className="scope-box">
          <legend className="field-label">Campos (opcional)</legend>
          <p className="text-xs text-muted" style={{ margin: '0 0 8px' }}>Deixe vazio para o connect.js achar sozinho pelo name/id (nome, email, telefone…). Preencha só se a página usar nomes diferentes.</p>
          {LEAD_FIELDS.map((f) => (
            <label key={f} className="scope-row">
              <span className="cell-stack" style={{ width: 90 }}><span className="text-sm">{FIELD_LABEL[f]}</span></span>
              <input className="input mono" value={fields[f] ?? ''} onChange={(e) => setFields((prev) => ({ ...prev, [f]: e.target.value }))} placeholder="automático" aria-label={`Seletor de ${FIELD_LABEL[f]}`} />
            </label>
          ))}
        </fieldset>
        <Field label="Caixa de consentimento (opcional)" hint="Se informada e desmarcada, o connect.js não envia."><input className="input mono" value={consent} onChange={(e) => setConsent(e.target.value)} placeholder="#lgpd" /></Field>
        {error && <div className="acc-error" role="alert"><TriangleAlert size={16} /><div><strong>Não foi possível salvar.</strong><span>{error}</span></div></div>}
      </div>
    </SidePanel>
  );
}

function CodeSample({ code, label }: { code: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard?.writeText(code)
    .then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })
    .catch(() => pushErro('Não consegui copiar', 'Selecione o texto e copie à mão.'));
  return (
    <div className="cp-code">
      <pre tabIndex={0} aria-label={label}><code>{code}</code></pre>
      <button type="button" className="btn btn-sm" onClick={() => void copy()}><Copy size={12} /> {copied ? 'Copiado' : 'Copiar'}</button>
    </div>
  );
}

function IntegrationsPane() {
  const testHtml = `<form id="form-contato">
  <input name="nome" placeholder="Seu nome" required>
  <input name="email" type="email" placeholder="Seu e-mail" required>
  <input name="telefone" placeholder="WhatsApp">
  <textarea name="mensagem"></textarea>
  <!-- armadilha para robôs: invisível para pessoas -->
  <input name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px">
  <button type="submit">Enviar</button>
</form>`;
  const curl = `curl -X POST ${location.origin}/api/connect/leads \\
  -H "Authorization: Bearer kld_live_…" \\
  -H "Content-Type: application/json" \\
  -d '{
    "form": "#form-contato",
    "lead": {
      "nome": "Maria Souza",
      "email": "maria@exemplo.com",
      "telefone": "11999998888",
      "mensagem": "Quero saber mais"
    }
  }'`;
  return (
    <div className="cp-guide">
      <section>
        <h2>Conectar uma página</h2>
        <ol className="cp-steps">
          <li><strong>Cadastre o site e o formulário</strong><span>Na aba Projetos, informe o endereço da página e o seletor do formulário.</span></li>
          <li><strong>Emita a chave do snippet</strong><span>Na aba Chaves de API. Ela aparece uma única vez, já dentro da tag pronta para colar.</span></li>
          <li><strong>Cole a tag antes de <code>&lt;/body&gt;</code></strong><span>O script não muda o visual da página nem atrapalha o envio normal do formulário.</span></li>
          <li><strong>Envie um teste e confira em Leads</strong><span>Cada envio cria um lead no funil do projeto, com a página e a campanha de origem. Com chave de teste, ele recebe a tag Teste.</span></li>
        </ol>
        <p className="cp-guide-note">A chave do snippet só cria leads daquele projeto e só funciona na página cadastrada. O limite é de 10 envios por minuto por visitante e 60 por chave. Chaves de leitura nunca vão no código da página.</p>
      </section>
      <section>
        <h2>Formulário de teste</h2>
        <p>Cole na página para conferir a conexão. O campo <code>website</code> é uma armadilha para robôs: se vier preenchido, o envio é descartado.</p>
        <CodeSample code={testHtml} label="Código do formulário de teste" />
      </section>
      <section>
        <h2>Envio pelo servidor</h2>
        <p>Para quem prefere mandar o lead pelo servidor da página, sem o script no navegador.</p>
        <CodeSample code={curl} label="Exemplo de envio pelo servidor" />
      </section>
      <section>
        <h2>Outras conexões</h2>
        <ul className="cp-links">
          <li><div><strong>Formulários do site</strong><span>Diagnóstico e Materiais já mandam os leads sozinhos, pela fonte Site Kalidash.</span></div><a className="btn btn-sm" href="#/formularios">Abrir formulários</a></li>
          <li><div><strong>Webhooks</strong><span>Entrada e saída de dados com outros sistemas, em Configurações.</span></div><a className="btn btn-sm" href="#/configuracoes/webhooks">Abrir webhooks</a></li>
        </ul>
      </section>
    </div>
  );
}
