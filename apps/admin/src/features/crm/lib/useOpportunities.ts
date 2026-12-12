import { registerUsedTags } from '../../tags/lib/tagSync';
import { useCallback, useEffect, useState } from 'react';
import type { Opportunity } from '../../../shared/types';
import { apiFetch } from '../../../shared/api/http';
import { SEED_DEMO } from '../../../shared/lib/seedDemo';
import { sampleOppsStore } from '../mocks/opportunities';

/** Carrega as oportunidades da API (a rota /api/leads ainda as serve). */
export function useOpportunities() {
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAll = useCallback(
    () =>
      apiFetch(`/api/leads`)
        .then((res) => {
          if (!res.ok) throw new Error(String(res.status));
          return res.json();
        })
        .then((data: Opportunity[] | null) => {
          setOpportunities(data || []);
          registerUsedTags((data || []).flatMap((o) => o.tags ?? []));
        })
        .catch(async (err) => {
          if (SEED_DEMO && err instanceof TypeError) {
            const { DEMO_OPPORTUNITIES } = await import('../mocks/opportunitiesDemo');
            if (sampleOppsStore.get().length === 0) {
              sampleOppsStore.set(DEMO_OPPORTUNITIES.map((o) => ({ ...o, tags: [...o.tags] })));
            }
            registerUsedTags(DEMO_OPPORTUNITIES.flatMap((o) => o.tags ?? []));
            setError(null);
            return;
          }
          console.error('Erro ao carregar oportunidades:', err);
          setError('As oportunidades não carregaram do servidor.');
        })
        .finally(() => setLoading(false)),
    [],
  );

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    void fetchAll();
  }, [fetchAll]);

  return { opportunities, setOpportunities, loading, error, reload };
}
