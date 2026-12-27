import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { LogOut, Moon, Settings, Sun } from 'lucide-react';
import Dashboard from './features/dashboard/pages/Dashboard';
import Clients from './features/crm/pages/Clients';
import Leads from './features/crm/pages/Leads';
import Opportunities from './features/crm/pages/Opportunities';
import PeopleCompanies from './features/crm/pages/PeopleCompanies';
import PipelineSettings from './features/workflow/pages/PipelineSettings';
import Projects from './features/projects/pages/Projects';
import Login from './features/access/pages/Login';
import AuthorizeAgent, { OAUTH_PENDING_KEY } from './features/access/pages/AuthorizeAgent';
import Unreachable from './features/access/pages/Unreachable';
import SettingsPage from './features/settings/pages/Settings';
import Tasks from './features/workflow/pages/Tasks';
import { ErrorBoundary } from './shared/components/ErrorBoundary';
import { NAV_GROUPS, isActive } from './nav';
import { useHashRoute } from './shared/lib/router';
import { ShellContext, useShell } from './shared/lib/shell';
import { EmptyState, Page, PageHeader } from './shared/components/ui';
import ToastHost from './shared/components/Toasts';
import GlobalScrollLight from './shared/components/GlobalScrollLight';
import { TagManagerHost } from './features/tags/components/TagsAdmin';
import MobileDock from './shared/components/MobileDock';
import NotificationBell from './shared/components/NotificationBell';
import { initWorkflowSync } from './features/workflow/lib/workflowSync';
import { initCrmSync } from './features/crm/lib/crmSync';
import { startProjectSources } from './features/projects/lib/projectSources';
import { startTaskNotifications } from './features/workflow/lib/taskNotify';
import { initAuth, logout, useAuth } from './features/access/lib/auth';
import { loadTeam } from './features/access/lib/teamSync';
import { useCan } from './features/access/lib/permissions';
import { initials } from './shared/lib/format';
import { localUserStore } from './features/access/mocks/team';
import { useStore } from './shared/lib/store';
import { loadDarkTheme, saveDarkTheme, themeColor } from './shared/lib/theme';
import { LoadingState } from './shared/components/LoadingState';
import { loadAutomationServer } from './features/email/lib/automationsApi';

// O editor de e-mail é pesado: só é baixado quando a página de E-mails é aberta.
const Emails = lazy(() => import('./features/email/Emails'));
// React Flow (workflow das tarefas) também só carrega quando preciso.
const TaskWorkflow = lazy(() => import('./features/workflow/pages/TaskWorkflow'));
// O editor de texto do Blog (TipTap) também.
const Blog = lazy(() => import('./features/blog/pages/Blog'));
// Materiais usam o mesmo editor do blog.
const Materials = lazy(() => import('./features/materials/pages/Materials'));
// Formulários do site (perguntas e textos de cada formulário).
const Forms = lazy(() => import('./features/forms/pages/Forms'));
// Analytics usa recharts e as métricas de aquisição: só carrega quando a página abre.
const Analytics = lazy(() => import('./features/analytics/pages/Analytics'));
// Tráfego, Automações, Newsletter e PipelineBuilder sob demanda: reduz o bundle inicial.
const Traffic = lazy(() => import('./features/traffic/pages/Traffic'));
const Automations = lazy(() => import('./features/email/pages/Automations'));
const AutomationRuleEditor = lazy(() => import('./features/email/pages/AutomationRuleEditor'));
const PipelineBuilder = lazy(() => import('./features/workflow/PipelineBuilder'));
const Newsletter = lazy(() => import('./features/email/pages/Newsletter'));
// Documentação extensa (equipe + devs): carregada sob demanda.
const Docs = lazy(() => import('./features/docs/pages/Docs'));
function NotFound({ path }: { path: string }) {
  return (
    <Page>
      <PageHeader title="Página não encontrada" />
      <EmptyState title={`Não existe nada em ${path}`}>Use o menu lateral para voltar.</EmptyState>
    </Page>
  );
}

function NoPermission() {
  return (
    <Page>
      <PageHeader title="Sem permissão" />
      <EmptyState title="Você não tem acesso a esta página">Ela existe, mas o seu perfil não a abre. Peça a permissão a um Admin.</EmptyState>
    </Page>
  );
}

const ROLE_NAME = { ADMIN: 'Admin', MANAGER: 'Gerente', SELLER: 'Vendedor' } as const;

function Loading() {
  return <LoadingState items={['a página']} />;
}

function Redirect({ to }: { to: string }) {
  const { navigate } = useShell();
  useEffect(() => { navigate(to); }, [navigate, to]);
  return <Loading />;
}

export default function App() {
  const { segments, path, navigate } = useHashRoute();
  const [isReady, setIsReady] = useState(false);
  const auth = useAuth();
  const [localUser] = useStore(localUserStore);
  const currentUser = auth.status === 'in' && auth.user ? auth.user : localUser;
  const can = useCan();
  useEffect(() => { void initAuth(); }, []);
  // Consentimento do OAuth do MCP: sem sessão, guarda o pedido e volta a ele depois do login (o Google devolve à raiz).
  const isConsent = segments[0] === 'autorizar-agente';
  useEffect(() => {
    if (isConsent && auth.status === 'anon' && window.location.search) sessionStorage.setItem(OAUTH_PENDING_KEY, window.location.search);
    if (!isConsent && auth.status === 'in') {
      const pending = sessionStorage.getItem(OAUTH_PENDING_KEY);
      if (pending) window.location.replace(`/autorizar-agente${pending}`);
    }
  }, [isConsent, auth.status]);
  // Os dados só são pedidos à API depois de saber quem está logado (ou que a API não exige login).
  const authSettled = auth.status === 'off' || auth.status === 'in';
  useEffect(() => {
    if (!authSettled) return;
    if (auth.status === 'in') void loadTeam();
    void initWorkflowSync().then(initCrmSync).then(startProjectSources).then(startTaskNotifications);
    // Se o servidor roda os passos de funil, o motor do navegador (events.ts) não repete esses passos.
    void loadAutomationServer();
  }, [authSettled]); // eslint-disable-line react-hooks/exhaustive-deps
  const [isDarkMode, setIsDarkMode] = useState(loadDarkTheme);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkMode);
    saveDarkTheme(isDarkMode);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeColor(isDarkMode));
    return () => { document.documentElement.classList.remove('dark'); };
  }, [isDarkMode]);

  // A splash sai no primeiro quadro em que a tela já está desenhada, não num tempo fixo: eram 600ms parados
  // mesmo com tudo em cache, e quem abre o admin dez vezes por dia sentia isso toda vez (15/12/2026).
  // Os dois requestAnimationFrame garantem que a saída comece depois do primeiro paint, não junto dele.
  useEffect(() => {
    let frame = 0;
    frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => setIsReady(true)); });
    return () => cancelAnimationFrame(frame);
  }, []);

  const toggleTheme = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!document.startViewTransition) {
      setIsDarkMode((prev) => !prev);
      return;
    }
    const x = e.clientX;
    const y = e.clientY;
    const endRadius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    document.documentElement.classList.add('theme-transitioning');
    const transition = document.startViewTransition(() => setIsDarkMode((prev) => !prev));
    transition.ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`] },
        { duration: 400, easing: 'ease-out', pseudoElement: '::view-transition-new(root)' },
      );
    });
    transition.finished.finally(() => {
      document.documentElement.classList.remove('theme-transitioning');
    });
  };

  const shell = useMemo(
    () => ({ dark: isDarkMode, openMenu: () => setIsMobileMenuOpen(true), navigate: (to: string) => { setIsMobileMenuOpen(false); navigate(to); } }),
    [navigate, isDarkMode],
  );

  if (auth.status === 'loading') return <div className="app-wrapper"><Loading /></div>;
  if (auth.status === 'anon') return <div className="app-wrapper"><Login /></div>;
  if (isConsent && auth.status === 'in') return <div className="app-wrapper"><AuthorizeAgent /></div>;
  if (auth.status === 'unreachable') return <div className="app-wrapper"><Unreachable /></div>;
  if (auth.status === 'nologin') return <div className="app-wrapper"><Unreachable nologin /></div>;

  const [root, second, third, fourth] = segments;
  let page: ReactNode;
  switch (root) {
    case undefined:
    case 'dashboard':
      page = <Dashboard />;
      break;
    case 'analytics':
      page = can.has('analytics:read') ? <Analytics view={second} /> : <NoPermission />;
      break;
    case 'leads':
      page = <Leads />;
      break;
    case 'oportunidades':
      if (second === 'pipelines' && third === 'nova') page = can.managePipelines ? <PipelineBuilder onBack={() => navigate('/oportunidades/pipelines')} /> : <NoPermission />;
      else if (second === 'pipelines') page = can.managePipelines ? <PipelineSettings pipelineId={third} /> : <NoPermission />;
      else page = <Opportunities />;
      break;
    case 'tarefas':
      page = second ? <Redirect to={`/automacoes/workflow/${second}`} /> : <Tasks />;
      break;
    case 'pessoas-empresas':
      page = <PeopleCompanies />;
      break;
    case 'clientes':
      page = <Clients />;
      break;
    case 'automacoes':
      if (second === 'workflow' && third) page = can.managePipelines ? <TaskWorkflow key={third} pipelineId={third} /> : <NoPermission />;
      else if (second === 'regras') {
        page = (
          <AutomationRuleEditor
            key={`${third ?? 'nova'}:${fourth ?? ''}`}
            pipelineId={third === 'nova' ? undefined : third}
            stepId={third === 'nova' ? 'nova' : fourth}
          />
        );
      }
      else if (second === 'workflows') page = <Automations key="workflows" initialTab="workflows" />;
      else if (second === 'webhooks') page = <Automations key="webhooks" initialTab="webhooks" />;
      else if (second === 'nova') page = <Automations key="nova" gallery />;
      else page = <Automations key="root" />;
      break;
    case 'blog':
      page = can.manageBlog ? <Blog postId={second} /> : <NoPermission />;
      break;
    case 'materiais':
      page = can.manageBlog ? <Materials materialId={second} /> : <NoPermission />;
      break;
    case 'formularios':
      page = can.manageBlog ? <Forms key={second ?? 'lista'} formId={second} /> : <NoPermission />;
      break;
    case 'newsletter':
      page = <Newsletter />;
      break;
    case 'links':
      page = can.manageBlog ? <Traffic view="links" /> : <NoPermission />; // endereço antigo
      break;
    case 'trafego':
      page = can.manageBlog ? <Traffic view={second} sub={third} /> : <NoPermission />;
      break;
    case 'projetos':
      page = can.manageKeys ? <Projects /> : <NoPermission />;
      break;
    case 'configuracoes':
      page = <SettingsPage key={second ?? 'profile'} initialTab={second} />;
      break;
    case 'docs':
      page = <Docs sectionId={second} />;
      break;
    case 'emails':
      page = <Emails />;
      break;
    case 'dom':
    case 'ideias':
      if (second === 'teste' && third === 'dashboard') page = <Redirect to="/dashboard" />;
      else page = <NotFound path={path} />;
      break;
    default:
      page = <NotFound path={path} />;
  }

  return (
    <ShellContext.Provider value={shell}>
      <div className={`app-wrapper ${isDarkMode ? 'dark' : ''}`}>
        <div className={`splash-screen ${isReady ? 'hide' : ''}`}>
          <div className="splash-logo" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <img src={isDarkMode ? '/kalidash-logo-white.svg' : '/kalidash-logo.svg'} alt="Kalidash Logo" style={{ width: '220px', height: 'auto' }} />
          </div>
        </div>

        <div className="layout">
          <div className={`sidebar-backdrop ${isMobileMenuOpen ? 'show' : ''}`} onClick={() => setIsMobileMenuOpen(false)}></div>

          <aside
            className={`sidebar animate-sidebar ${isMobileMenuOpen ? 'mobile-open' : ''}`}
            onAnimationEnd={(e) => e.currentTarget.classList.remove('animate-sidebar')}
          >
            <div style={{ padding: '16px 18px', marginBottom: '2px', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <img src={isDarkMode ? '/kalidash-icon-white.svg' : '/kalidash-icon.svg'} alt="Kalidash Icon" style={{ width: '28px', height: 'auto' }} />
              <span className="font-bold text-base" style={{ letterSpacing: '-0.02em' }}>Kalidash</span>
            </div>

            

            <nav style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
              {NAV_GROUPS.map((group, i) => (
                <div key={group.title ?? i}>
                  {group.title && <div className="nav-group-title">{group.title}</div>}
                  {group.items.filter((it) => (it.path !== '/analytics' || can.has('analytics:read')) && (it.path !== '/projetos' || can.manageKeys) && ((it.path !== '/blog' && it.path !== '/trafego' && it.path !== '/materiais' && it.path !== '/formularios') || can.manageBlog)).map(({ path: to, label, Icon, beta }) => {
                    const active = isActive(path === '/' ? '/dashboard' : path, to);
                    return (
                      <a key={to} href={`#${to}`} className={`nav-link ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined} onClick={() => setIsMobileMenuOpen(false)}>
                        <Icon size={18} className="nav-icon" strokeWidth={active ? 2.5 : 2} /> {label}
                        {beta && <span className="nav-beta" title="Em teste: pode mudar e ainda não faz tudo no servidor">Beta</span>}
                      </a>
                    );
                  })}
                </div>
              ))}

              <div style={{ marginTop: 'auto', paddingBottom: '2px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <NotificationBell onNavigate={() => setIsMobileMenuOpen(false)} />
                <a href="#" className="nav-link" onClick={toggleTheme}>
                  {isDarkMode ? <><Sun size={18} className="nav-icon" strokeWidth={2} /> Usar tema claro</> : <><Moon size={18} className="nav-icon" strokeWidth={2} /> Usar tema escuro</>}
                </a>
                {auth.status === 'in' && (
                  <a href="#" className="nav-link" onClick={(e) => { e.preventDefault(); void logout(); }}>
                    <LogOut size={18} className="nav-icon" strokeWidth={2} /> Sair
                  </a>
                )}
              </div>
            </nav>
            {currentUser && (
              <div
                className="sidebar-user"
                data-testid="session-user"
                onClick={() => {
                  navigate('/configuracoes');
                  setIsMobileMenuOpen(false);
                }}
                title="Ver perfil nas configurações"
              >
                {currentUser.avatarUrl ? (
                  <img src={currentUser.avatarUrl} alt={currentUser.name} referrerPolicy="no-referrer" className="avatar" style={{ width: '32px', height: '32px', borderRadius: '50%', objectFit: 'cover' }} />
                ) : (
                  <span className="avatar">{initials(currentUser.name || currentUser.email)}</span>
                )}
                <div className="cell-stack">
                  <span className="cell-primary">{currentUser.name || currentUser.email}</span>
                  <span className="text-xs text-muted">{ROLE_NAME[currentUser.role] ?? currentUser.role}</span>
                </div>
                {auth.status === 'in' ? (
                  <button
                    type="button"
                    className="icon-btn bare"
                    onClick={(e) => {
                      e.stopPropagation();
                      void logout();
                    }}
                    title="Sair"
                    aria-label="Sair"
                  >
                    <LogOut size={16} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="icon-btn bare"
                    title="Configurações de perfil"
                    aria-label="Configurações de perfil"
                    tabIndex={-1}
                  >
                    <Settings size={14} />
                  </button>
                )}
              </div>
            )}
          </aside>

          <main className="main-content" style={{ background: 'var(--bg-app)' }}>
            <ErrorBoundary resetKey={path}>
              <Suspense fallback={<Loading />}>{page}</Suspense>
            </ErrorBoundary>
          </main>
          <MobileDock path={path} menuOpen={isMobileMenuOpen} onMenu={() => setIsMobileMenuOpen((v) => !v)} onNavigate={() => setIsMobileMenuOpen(false)} />
        </div>
        <ToastHost />
        <GlobalScrollLight />
        <TagManagerHost />
      </div>
    </ShellContext.Provider>
  );
}
