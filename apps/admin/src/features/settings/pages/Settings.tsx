import { Fragment, useEffect, useMemo, useState } from 'react';
import { BellRing, Camera, LogOut, Plus, RotateCcw, Trash2, Upload, Volume2 } from 'lucide-react';
import type { Role, TeamMember } from '../../../shared/domain';
import { initials } from '../../../shared/lib/format';
import { newId, useStore } from '../../../shared/lib/store';
import { getPushPermission, playNotificationSound, pushErro, pushNotificacao, setPush, setSound, testBrowserPush, usePushPref, useSoundPref } from '../../../shared/lib/notify';
import { authStore, logout, useAuth } from '../../access/lib/auth';
import { useCan } from '../../access/lib/permissions';
import { changeMemberRole, inviteMember, setMemberActive } from '../../access/lib/teamSync';
import { loadTokens, tokensStore } from '../../access/lib/accessSync';
import type { ApiToken } from '../../access/lib/accessSync';
import { activeTokensOf } from '../../access/lib/scopes';
import { useCrmMode } from '../../../shared/lib/crmMode';
import { retryCrmSync, useCrmError } from '../../crm/lib/crmSync';
import { historyStore } from '../../crm/lib/history';
import { auditRowOf } from '../../crm/lib/historyText';
import { loadRecentHistory } from '../../crm/lib/historySync';
import { auditLog, LOCAL_USER_ID, localUserStore, teamStore } from '../../access/mocks/team';
import { CustomSelect, EmptyState, ErrorBanner, Field, Page, PageHeader, PopupDialog, SampleBanner, SearchBox, SidePanel, Switch, Tabs } from '../../../shared/components/ui';
import { PermissionsTab, TokensTab } from '../../access/components/Access';
import { WebhooksTab } from '../components/WebhooksTab';
import { McpTab } from '../../access/components/McpTab';
import { StatusBadge, LabelBadge } from '../../../shared/components/badges';

type Tab = 'profile' | 'team' | 'permissions' | 'tokens' | 'mcp' | 'notifications' | 'webhooks' | 'audit';
const VALID_TABS = new Set<Tab>(['profile', 'team', 'permissions', 'tokens', 'mcp', 'notifications', 'webhooks', 'audit']);
const resolveSettingsTab = (raw?: string): Tab => {
  if (raw === 'notificacoes') return 'notifications';
  if (raw && VALID_TABS.has(raw as Tab)) return raw as Tab;
  return 'profile';
};

const ROLE_LABEL: Record<Role, string> = { ADMIN: 'Admin', MANAGER: 'Gerente', SELLER: 'Vendedor' };
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Nunca');

// Quem vê e faz o quê. Ver docs/system-core.md.
const ROLE_MATRIX: { role: Role; sees: string; does: string }[] = [
  { role: 'ADMIN', sees: 'Todo o funil, o dashboard, analytics e todas as configurações.', does: 'Gerencia equipe, permissões, integrações, chaves, webhooks, blog e materiais. Redistribui leads. Não pode remover o último Admin.' },
  { role: 'MANAGER', sees: 'Todo o funil, o dashboard, analytics e a lista da equipe.', does: 'Opera CRM, funis, blog, materiais, projetos conectados, chaves, automações e webhooks. Redistribui leads. Não convida nem altera papéis da equipe.' },
  { role: 'SELLER', sees: 'Só os leads e as oportunidades em que é o responsável, além do próprio perfil.', does: 'Opera os próprios leads, oportunidades e tarefas. Quem cria fica sempre como responsável; trocar o responsável é do Gerente ou Admin.' },
];

export default function Settings({ initialTab }: { initialTab?: string }) {
  const crmMode = useCrmMode();
  const crmError = useCrmError();
  const auth = useAuth();
  const [tab, setTab] = useState<Tab>(() => resolveSettingsTab(initialTab));
  return (
    <Page>
      <PageHeader title="Configurações" subtitle="Seu perfil, a equipe, os acessos e as integrações." />
      {crmError && tab !== 'webhooks' && (
        <ErrorBanner title="Não consegui sincronizar o CRM com o servidor." onRetry={() => void retryCrmSync()}>
          {crmError}
        </ErrorBanner>
      )}
      {/* Com o login e o CRM na API tudo aqui é real; os webhooks gravam na API (webhooks_in.go, webhooks_out.go). */}
      {!crmError && crmMode !== 'loading' && !(auth.status === 'in' && crmMode === 'api') && tab !== 'webhooks' && (
        <SampleBanner>
          {auth.status === 'in' ? 'A equipe, o perfil, as permissões e os tokens de API são reais (login ligado).' : 'O login está desligado neste servidor: a equipe e o perfil são de exemplo e o admin abre sem autenticação.'}{' '}
          {crmMode === 'api' ? 'A Auditoria já mostra o histórico real de mudanças.' : 'A Auditoria só vira real quando o CRM está na API.'} O que é de exemplo não é gravado.
        </SampleBanner>
      )}
      <Tabs
        tabs={[{ id: 'profile' as Tab, label: 'Meu perfil' }, { id: 'team' as Tab, label: 'Equipe e acessos' }, { id: 'permissions' as Tab, label: 'Permissões' }, { id: 'tokens' as Tab, label: 'Tokens de API' }, { id: 'mcp' as Tab, label: 'MCP e agentes' }, { id: 'notifications' as Tab, label: 'Notificações' }, { id: 'webhooks' as Tab, label: 'Webhooks' }, { id: 'audit' as Tab, label: 'Auditoria' }]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'profile' && <ProfileTab />}
      {tab === 'team' && <TeamTab />}
      {tab === 'permissions' && <PermissionsTab />}
      {tab === 'tokens' && <TokensTab />}
      {tab === 'mcp' && <McpTab onGoTokens={() => setTab('tokens')} />}
      {tab === 'notifications' && <NotificationsTab />}
      {tab === 'webhooks' && <WebhooksTab />}
      {tab === 'audit' && <AuditTab />}
    </Page>
  );
}


function GoogleIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" style={{ flexShrink: 0 }}>
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
    </svg>
  );
}

function ProfileTab() {
  const [, setTeam] = useStore(teamStore);
  const auth = useAuth();
  const [localUser] = useStore(localUserStore);
  const me = auth.status === 'in' ? auth.user : localUser;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !me) return;
    const reader = new FileReader();
    reader.onload = () => {
      const url = reader.result as string;
      let stored = false;
      try { localStorage.setItem('kalidash_user_avatar_' + me.id, url); stored = true; } catch { /* imagem grande demais ou sem armazenamento */ }
      setTeam((prev) => prev.map((m) => (m.id === me.id ? { ...m, avatarUrl: url } : m)));
      if (auth.status === 'in') {
        authStore.set((s) => ({ ...s, user: s.user ? { ...s.user, avatarUrl: url } : undefined }));
      } else {
        localUserStore.set((u) => ({ ...u, avatarUrl: url }));
      }
      if (stored) pushNotificacao('Foto trocada neste navegador', 'Em outro navegador ou computador continua a foto da sua conta Google.');
      else pushErro('A foto não ficou guardada', 'Ela some ao recarregar a página. Tente uma imagem menor.');
    };
    reader.readAsDataURL(file);
  };

  const handleRemovePhoto = () => {
    if (!me) return;
    if (me.id) {
      try { localStorage.removeItem('kalidash_user_avatar_' + me.id); } catch {}
    }
    setTeam((prev) => prev.map((m) => (m.id === me.id ? { ...m, avatarUrl: undefined } : m)));
    if (auth.status === 'in') {
      authStore.set((s) => ({ ...s, user: s.user ? { ...s.user, avatarUrl: undefined } : undefined }));
    } else {
      localUserStore.set((u) => ({ ...u, avatarUrl: undefined }));
    }
    pushNotificacao('Foto removida', 'A foto escolhida neste navegador foi removida.');
  };

  if (!me) return <EmptyState title="Perfil indisponível" />;

  const isGoogleConnected = auth.status === 'in' || Boolean(me.email);

  return (
    <div className="settings-pane form-stack">
      {/* 1. Card de Identidade e Foto */}
      <section className="panel-card profile-card" style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', width: '72px', height: '72px' }}>
          {me.avatarUrl ? (
            <img src={me.avatarUrl} alt={me.name} referrerPolicy="no-referrer" className="avatar profile-avatar" style={{ width: '72px', height: '72px', borderRadius: '50%', objectFit: 'cover' }} />
          ) : (
            <span className="avatar profile-avatar" style={{ width: '72px', height: '72px', fontSize: '24px' }}>{initials(me.name || me.email)}</span>
          )}
          <label
            htmlFor="profile-photo-input"
            title="Alterar foto"
            style={{
              position: 'absolute',
              bottom: '-2px',
              right: '-2px',
              width: '26px',
              height: '26px',
              borderRadius: '50%',
              background: 'var(--color-primary, #6366f1)',
              color: '#fff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
            }}
          >
            <Camera size={13} />
            <input
              id="profile-photo-input"
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
          </label>
        </div>
        <div className="cell-stack" style={{ flex: 1, minWidth: '200px' }}>
          <span className="cell-primary" style={{ fontSize: '18px', fontWeight: 600 }}>{me.name || me.email}</span>
          {me.name && me.name !== me.email && <span className="text-muted">{me.email}</span>}
          <span className="text-xs text-muted">A foto carregada aqui aparece só neste navegador.</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '6px' }}>
            <LabelBadge tone={me.role === 'ADMIN' ? 'accent' : me.role === 'MANAGER' ? 'info' : 'neutral'}>{ROLE_LABEL[me.role]}</LabelBadge>
            <label htmlFor="profile-photo-input" className="btn btn-sm" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <Upload size={12} /> Carregar foto
            </label>
            {me.avatarUrl && (
              <button type="button" className="btn btn-sm btn-subtle text-danger" onClick={handleRemovePhoto}>
                Remover foto
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 2. Conta Conectada Real (Google) */}
      <section className="panel-card">
        <h2 className="section-title" style={{ margin: '0 0 4px', fontSize: '16px', fontWeight: 600 }}>Conta conectada</h2>
        <p className="text-sm text-muted" style={{ margin: '0 0 16px' }}>
          É com esta conta Google que você entra no painel.
        </p>

        <ul className="row-list" style={{ margin: 0 }}>
          <li className="row-item" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px 14px', padding: '12px 16px' }}>
            <div style={{ display: 'flex', flex: 'none', alignItems: 'center', justifyContent: 'center', width: '38px', height: '38px', borderRadius: '10px', background: 'var(--bg-hover, rgba(125,125,125,0.06))', border: '1px solid var(--border-subtle)' }}>
              <GoogleIcon />
            </div>

            <div className="cell-stack" style={{ flex: 1, minWidth: '180px' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 8px' }}>
                <span className="cell-primary" style={{ fontWeight: 600 }}>Google Workspace</span>
                <StatusBadge tone={isGoogleConnected ? 'success' : 'neutral'}>
                  {isGoogleConnected ? 'Conectada' : 'Não conectada'}
                </StatusBadge>
              </div>
              <span className="text-xs text-muted" style={{ marginTop: '2px', fontFamily: 'monospace' }}>
                {me.email}
              </span>
            </div>

          </li>
        </ul>
      </section>

      {/* 3. Card de Sessão & Segurança */}
      <section className="panel-card">
        <h2 className="section-title">Sessão e segurança</h2>
        {auth.status === 'in' ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px 16px' }}>
            <p className="text-sm text-muted" style={{ flex: '1 1 260px', margin: 0 }}>
              Você entrou com a conta Google {me.email}. A sessão dura 7 dias a partir do último uso e termina ao sair; se um Admin mudar o seu perfil ou desativar o seu acesso, vale na hora.
            </p>
            <button type="button" className="btn" onClick={() => void logout()}><LogOut size={14} /> Sair</button>
          </div>
        ) : (
          <p className="text-sm text-muted" style={{ margin: 0 }}>
            O login com Google está desligado neste servidor: o admin abre sem autenticação e o perfil acima é o de exemplo.
          </p>
        )}
      </section>
    </div>
  );
}



function TeamTab() {
  const [team, setTeam] = useStore(teamStore);
  const auth = useAuth();
  const can = useCan();
  const [inviting, setInviting] = useState(false);
  const [offering, setOffering] = useState<{ member: TeamMember; tokens: ApiToken[] } | null>(null);
  const api = auth.status === 'in'; // equipe na API; senão, o exemplo em memória
  const meId = api ? auth.user?.id : LOCAL_USER_ID;
  const admins = team.filter((m) => m.role === 'ADMIN' && m.status !== 'DISABLED').length;
  const readOnly = api && !can.manageTeam; // só Admin altera a equipe; o servidor também recusa

  const report = (err: string | null) => { if (err) pushErro('Não foi possível alterar a equipe', err); };
  const setRole = (id: string, role: Role) => (api ? changeMemberRole(id, role).then(report) : setTeam((prev) => prev.map((m) => (m.id === id ? { ...m, role } : m))));
  const deactivate = (id: string) => setMemberActive(id, false).then(report);
  // D13: os tokens são da organização e sobrevivem à pessoa. Antes de desativar, mostra os que ela criou e pede confirmação.
  const remove = async (m: TeamMember) => {
    if (!api) return setTeam((prev) => prev.filter((x) => x.id !== m.id));
    if (can.manageKeys) {
      await loadTokens();
      const tokens = activeTokensOf(tokensStore.get().data ?? [], m.id);
      if (tokens.length > 0) return setOffering({ member: m, tokens });
    }
    return deactivate(m.id);
  };
  const reactivate = (id: string) => setMemberActive(id, true).then(report);
  // O último Admin não perde o perfil nem sai
  const isLastAdmin = (m: TeamMember) => !!m.root || (m.role === 'ADMIN' && m.status !== 'DISABLED' && admins <= 1);

  return (
    <div className="settings-pane form-stack">
      <div className="pane-head" style={{ marginBottom: 0 }}>
        <p className="section-sub" style={{ margin: 0 }}>Quem entra no painel e com qual perfil. O ajuste fino do que cada pessoa pode fazer fica na aba Permissões.</p>
        {!readOnly && <button type="button" className="btn btn-solid" onClick={() => setInviting(true)}><Plus size={14} /> Convidar pessoa</button>}
      </div>

      <div className="table-card">
        <div className="table-scroll">
          <table className="data-table">
            <thead><tr><th>Pessoa</th><th>Perfil</th><th>Status</th><th>Último acesso</th><th style={{ width: '48px' }}></th></tr></thead>
            <tbody>
              {team.map((m) => (
                <tr key={m.id}>
                  <td><div className="cell-avatar">{m.avatarUrl ? (
                    <img src={m.avatarUrl} alt={m.name} referrerPolicy="no-referrer" className="avatar" style={{ width: '32px', height: '32px', borderRadius: '50%', objectFit: 'cover' }} />
                  ) : (
                    <span className="avatar">{initials(m.name)}</span>
                  )}<div className="cell-stack"><span className="cell-primary">{m.name}{m.id === meId && <span className="text-muted"> (você)</span>}{m.root && <span className="text-muted"> · raiz</span>}</span><span className="text-xs text-muted">{m.email}</span></div></div></td>
                  <td>
                    <CustomSelect className="select select-sm" value={m.role} disabled={readOnly || isLastAdmin(m) || m.status === 'DISABLED' || (api && m.id === meId)} title={m.root ? 'Conta Admin raiz, definida no servidor' : isLastAdmin(m) ? 'Não dá para tirar o perfil do último Admin' : api && m.id === meId ? 'Você não pode mudar o seu próprio perfil' : undefined} onChange={(e) => setRole(m.id, e.target.value as Role)} aria-label={`Perfil de ${m.name}`}>
                      {(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                    </CustomSelect>
                  </td>
                  <td><StatusBadge tone={m.status === 'ACTIVE' ? 'success' : m.status === 'DISABLED' ? 'neutral' : 'warning'}>{m.status === 'ACTIVE' ? 'Ativo' : m.status === 'DISABLED' ? 'Desativado' : 'Aguardando 1º acesso'}</StatusBadge></td>
                  <td className="text-muted">{when(m.lastAccess)}</td>
                  <td>
                    {readOnly ? null : m.status === 'DISABLED' ? (
                      <button type="button" className="icon-btn bare" onClick={() => reactivate(m.id)} title="Reativar" aria-label={`Reativar ${m.name}`}><RotateCcw size={14} /></button>
                    ) : (
                      <button type="button" className="icon-btn bare" disabled={isLastAdmin(m) || m.id === meId} onClick={() => void remove(m)} title={m.root ? 'Conta Admin raiz, definida no servidor' : isLastAdmin(m) ? 'O último Admin não pode ser removido' : m.id === meId ? 'Você não pode se remover' : api ? 'Desativar acesso' : 'Remover'} aria-label={`${api ? 'Desativar' : 'Remover'} ${m.name}`}><Trash2 size={14} /></button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <section className="panel-card">
        <h2 className="section-title">O que cada perfil vê e faz</h2>
        <div className="role-grid">
          {ROLE_MATRIX.map((r) => (
            <div key={r.role} className="role-item">
              <LabelBadge tone={r.role === 'ADMIN' ? 'accent' : r.role === 'MANAGER' ? 'info' : 'neutral'}>{ROLE_LABEL[r.role]}</LabelBadge>
              <div><strong>Vê:</strong> {r.sees}</div>
              <div><strong>Faz:</strong> {r.does}</div>
            </div>
          ))}
        </div>
      </section>

      {offering && (
        <PopupDialog
          eyebrow="DESATIVAR PESSOA"
          tone="warning"
          title={`Desativar ${offering.member.name}?`}
          description={`${offering.member.name} criou ${offering.tokens.length === 1 ? '1 token de API ainda ativo' : `${offering.tokens.length} tokens de API ainda ativos`}. Os tokens são da organização: continuam valendo depois que a pessoa sai. Revogue na aba Tokens de API o que não deve mais funcionar.`}
          onClose={() => setOffering(null)}
          footer={<><button type="button" className="btn" onClick={() => setOffering(null)}>Cancelar</button><button type="button" className="btn btn-solid acc-btn-danger" onClick={() => { const id = offering.member.id; setOffering(null); void deactivate(id); }}>Desativar mesmo assim</button></>}
        >
          <ul className="row-list" style={{ margin: 0 }}>
            {offering.tokens.map((t) => (
              <li key={t.id} className="row-item"><div className="cell-stack"><span className="cell-primary">{t.name}{t.env === 'test' ? ' (teste)' : ''}</span><code className="text-xs text-muted">{t.prefix}…{t.last4}</code></div><span className="text-xs text-muted">{t.projectId ? 'Snippet de projeto' : t.scopes.length === 1 ? t.scopes[0] : `${t.scopes.length} escopos`}</span></li>
            ))}
          </ul>
        </PopupDialog>
      )}

      {inviting && <InvitePanel onClose={() => setInviting(false)} onInvite={async (m) => {
        if (api) {
          const err = await inviteMember(m.name, m.email, m.role);
          report(err);
          if (err) return;
        } else setTeam((prev) => [...prev, m]);
        setInviting(false);
      }} existing={team.map((m) => m.email.toLowerCase())} />}
    </div>
  );
}

function InvitePanel({ onClose, onInvite, existing }: { onClose: () => void; onInvite: (m: TeamMember) => void | Promise<void>; existing: string[] }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('SELLER');
  const [busy, setBusy] = useState(false);
  const emailOk = /^\S+@\S+\.\S+$/.test(email);
  const duplicate = existing.includes(email.trim().toLowerCase());

  const submit = async () => {
    if (busy || !name.trim() || !emailOk || duplicate) return;
    setBusy(true);
    try {
      await onInvite({ id: newId('u'), name: name.trim(), email: email.trim(), role, status: 'INVITED' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <SidePanel
      title="Convidar pessoa"
      subtitle="O acesso é liberado na hora, mas nenhum e-mail é enviado: avise a pessoa para entrar com a conta Google deste endereço."
      onClose={onClose}
      footer={<><button type="button" className="btn" disabled={busy} onClick={onClose}>Cancelar</button><button type="button" className="btn btn-solid" disabled={busy || !name.trim() || !emailOk || duplicate} onClick={() => void submit()}><Plus size={14} /> {busy ? 'Liberando…' : 'Liberar acesso'}</button></>}
    >
      <div className="form-stack">
        <Field label="Nome"><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
        <Field label="E-mail" hint={duplicate ? 'Esta pessoa já está na equipe.' : email && !emailOk ? 'Informe um e-mail válido.' : undefined}><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Perfil"><CustomSelect className="select" value={role} onChange={(e) => setRole(e.target.value as Role)}>{(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</CustomSelect></Field>
      </div>
    </SidePanel>
  );
}

const PERMISSION_META: Record<NotificationPermission | 'unsupported', { tone: 'success' | 'danger' | 'warning' | 'neutral'; label: string }> = {
  granted: { tone: 'success', label: 'Permitido' },
  denied: { tone: 'danger', label: 'Bloqueado no navegador' },
  default: { tone: 'warning', label: 'Aguardando permissão' },
  unsupported: { tone: 'neutral', label: 'Não suportado' },
};

function NotificationsTab() {
  const [push] = usePushPref();
  const [sound] = useSoundPref();
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() => getPushPermission());
  const [note, setNote] = useState('');
  const [okNote, setOkNote] = useState('');
  const supported = permission !== 'unsupported';

  const toggle = async (on: boolean) => {
    const ok = await setPush(on);
    setPermission(getPushPermission());
    setOkNote(on && ok ? 'Notificações push ativadas neste navegador.' : '');
    setNote(on && !ok ? (supported ? 'O navegador bloqueou as notificações. Libere nas permissões do site e tente de novo.' : 'Este navegador não suporta notificações.') : '');
  };

  const handleTestPush = async () => {
    const res = await testBrowserPush();
    setPermission(getPushPermission());
    if (res.ok) {
      setNote('');
      setOkNote('Notificação de teste enviada. Se não apareceu, verifique o "Não perturbe" do sistema.');
    } else {
      setOkNote('');
      setNote(res.reason ?? 'Não foi possível enviar a notificação de teste.');
    }
  };

  const permMeta = PERMISSION_META[permission];

  return (
    <div className="settings-pane form-stack">
      <section className="panel-card notif-list">
        <div className="notif-row">
          <div className="notif-text">
            <h2 className="section-title">Som de alerta</h2>
            <p className="text-sm text-muted">Toca um sinal curto quando chega um erro, um aviso ou uma notificação.</p>
          </div>
          <div className="notif-actions">
            <button type="button" className="btn btn-sm" onClick={() => playNotificationSound('notificacao', true)}>
              <Volume2 size={14} /> Testar som
            </button>
            <Switch checked={sound} onChange={setSound} label="Som de alerta" />
          </div>
        </div>
        <div className="notif-row">
          <div className="notif-text">
            <h2 className="section-title">Aviso do navegador <StatusBadge tone={permMeta.tone}>{permMeta.label}</StatusBadge></h2>
            <p className="text-sm text-muted">Mostra o aviso mesmo com o painel em outra aba ou minimizado. Vale só para este navegador.</p>
            {okNote && <p className="text-sm" role="status" style={{ color: '#10b981' }}>{okNote}</p>}
            {note && <p className="text-sm" role="alert" style={{ color: 'var(--danger, #ef4444)' }}>{note}</p>}
          </div>
          <div className="notif-actions">
            <button type="button" className="btn btn-sm" onClick={() => { void handleTestPush(); }} disabled={!supported}>
              <BellRing size={14} /> Testar aviso
            </button>
            <Switch checked={push} onChange={(on) => { void toggle(on); }} label="Aviso do navegador" />
          </div>
        </div>
      </section>
      <p className="text-sm text-muted notif-foot">
        O sino do menu recebe tudo, sempre: <strong>erros</strong> (falha de acesso ou de conexão), <strong>avisos</strong> (uma regra barrou a ação, como mover uma oportunidade com tarefa pendente) e <strong>notificações</strong> (o andamento dos negócios). Só o som e o aviso do navegador são opcionais.
      </p>
    </div>
  );
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Sem data';
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(new Date()) - start(d)) / 86400000);
  if (diff === 0) return 'Hoje';
  if (diff === 1) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}

function hourOf(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function AuditTab() {
  const [search, setSearch] = useState('');
  const crmMode = useCrmMode();
  const [history] = useStore(historyStore);
  // Com o CRM na API a Auditoria é o histórico real de mudanças; sem ela, o exemplo.
  const source = useMemo(() => (crmMode === 'api' ? history.map(auditRowOf) : auditLog), [crmMode, history]);
  useEffect(() => { if (crmMode === 'api') void loadRecentHistory(); }, [crmMode]);
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return source.filter((a) => !q || `${a.actor} ${a.action} ${a.target}`.toLowerCase().includes(q));
  }, [search, source]);

  return (
    <div className="settings-pane">
      <p className="section-sub">Quem fez o quê e quando. Este registro não pode ser editado nem apagado.</p>
      <div className="toolbar"><SearchBox value={search} onChange={setSearch} placeholder="Buscar por pessoa, ação ou alvo…" /></div>
      <div className="table-card">
        <div className="table-scroll">
          <table className="data-table data-table-cards audit-table">
            <thead><tr><th>O que aconteceu</th><th>Hora</th><th>Quem</th><th>Onde</th></tr></thead>
            <tbody>
              {rows.map((a, i) => {
                const day = dayLabel(a.at);
                const cut = a.action.indexOf(': ');
                return (
                  <Fragment key={a.id}>
                    {(i === 0 || dayLabel(rows[i - 1].at) !== day) && <tr className="audit-day"><td colSpan={4}>{day}</td></tr>}
                    <tr>
                      <td><div className="cell-stack"><span className="cell-primary">{cut > 0 ? a.action.slice(0, cut) : a.action}</span>{cut > 0 && <span className="text-xs text-muted">{a.action.slice(cut + 2)}</span>}</div></td>
                      <td data-label="Hora" className="text-muted audit-when" title={when(a.at)}>{hourOf(a.at)}</td>
                      <td data-label="Quem">{a.actor}</td>
                      <td data-label="Onde" className="text-muted">{a.target}</td>
                    </tr>
                  </Fragment>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={4}><EmptyState title="Nada encontrado" /></td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
