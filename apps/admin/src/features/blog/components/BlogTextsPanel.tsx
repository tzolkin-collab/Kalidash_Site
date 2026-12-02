import { useEffect, useState } from 'react';
import { ExternalLink, RotateCcw } from 'lucide-react';
import { ErrorBanner } from '../../../shared/components/ui';
import { LoadingState } from '../../../shared/components/LoadingState';
import { SaveBar, TextDefsEditor } from '../../../shared/components/TextDefsEditor';
import { request } from '../../../shared/api/http';
import { SITE_URL } from '../../../shared/lib/site';
import { changedFrom, type TextDef, type TextValues } from '../../../shared/lib/textDefs';

/* Blog > Textos e blocos: o que o site escrevia fixo em /blog e nos artigos (rótulos, estados vazios, o bloco de
 * conversão do fim do artigo, os artigos relacionados, o compartilhar e o banner de material sem material). A lista
 * de campos vem da API (apps/api/internal/blog/texts.go); salvar avisa o site, que mostra a mudança na próxima visita. */

type Payload = { texts: TextValues; defaults: TextValues; defs: TextDef[] };

const load = () => request<Payload>('/api/blog/texts');
const save = (texts: TextValues) => request<Payload>('/api/blog/texts', { method: 'PUT', json: { texts } });

export function BlogTextsPanel({ canEdit }: { canEdit: boolean }) {
  const [data, setData] = useState<Payload | null>(null);
  const [draft, setDraft] = useState<TextValues>({});
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    load()
      .then((d) => { if (live) { setData(d); setDraft(d.texts); setError(''); } })
      .catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : 'erro'); });
    return () => { live = false; };
  }, [attempt]);

  if (error) return <ErrorBanner title="Não consegui ler os textos do blog" onRetry={() => setAttempt((n) => n + 1)}>{error}</ErrorBanner>;
  if (!data) return <LoadingState prefix="Lendo" items={['os textos do blog']} />;

  const dirty = JSON.stringify(draft) !== JSON.stringify(data.texts);
  const isDefault = Object.keys(changedFrom(draft, data.defaults)).length === 0;

  const onSave = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const d = await save(changedFrom(draft, data.defaults));
      setData(d);
      setDraft(d.texts);
      setMessage({ tone: 'ok', text: 'Salvo. O blog mostra a mudança na próxima visita de cada página.' });
    } catch (e) {
      setMessage({ tone: 'error', text: e instanceof Error ? e.message : 'Não consegui salvar.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="stack" style={{ gap: 16, paddingBottom: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <p className="text-muted" style={{ margin: 0, fontSize: 13, maxWidth: '80ch' }}>
          Textos e blocos que valem para todo o blog. Campo apagado volta ao texto padrão (o que aparece dentro do campo).
          O topo de /blog fica em Galeria principal; os pedidos de e-mail, em Newsletter &gt; CTAs do site; as perguntas
          dos formulários, em Formulários.
        </p>
        <a className="btn btn-sm" href={`${SITE_URL}/blog`} target="_blank" rel="noreferrer"><ExternalLink size={13} /> Ver o blog</a>
      </div>
      {!canEdit && <div className="notice" role="status"><span>Você pode ver os textos; editar pede a permissão de editar o blog.</span></div>}
      <TextDefsEditor
        defs={data.defs}
        values={draft}
        defaults={data.defaults}
        disabled={!canEdit}
        onChange={(k, v) => { setMessage(null); setDraft((d) => ({ ...d, [k]: v })); }}
      />
      {canEdit && (
        <SaveBar
          dirty={dirty}
          saving={saving}
          message={message}
          onDiscard={() => { setDraft(data.texts); setMessage(null); }}
          onSave={() => void onSave()}
          extra={!isDefault && (
            <button type="button" className="btn btn-ghost" disabled={saving} onClick={() => { setMessage(null); setDraft(data.defaults); }}>
              <RotateCcw size={13} /> Tudo no padrão
            </button>
          )}
        />
      )}
    </div>
  );
}
