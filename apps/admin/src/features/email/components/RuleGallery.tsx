import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { Step } from '../../../shared/domain';
import { EmptyState, PageHeader, SearchBox } from '../../../shared/components/ui';
import RuleSentence, { useRuleText } from '../../workflow/components/RuleSentence';
import { RECIPE_TOPICS, type RuleRecipe } from '../../workflow/components/StepsEditor';
import { ruleTextPlain } from '../../workflow/lib/ruleSentence';

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** "Nova regra": busca, assuntos à esquerda e os modelos já escritos como frase. */
export default function RuleGallery({ models, onBlank, onPick }: { models: { recipe: RuleRecipe; step: Step }[]; onBlank: () => void; onPick: (id: string) => void }) {
  const text = useRuleText();
  const [topic, setTopic] = useState('all');
  const [query, setQuery] = useState('');
  const topics = [{ id: 'all', label: 'Todos', recipes: models.map((m) => m.recipe.id) }, ...RECIPE_TOPICS]
    .map((t) => ({ ...t, count: models.filter((m) => t.recipes.includes(m.recipe.id)).length }))
    .filter((t) => t.count > 0);
  const words = plain(query).split(/\s+/).filter(Boolean);
  // Quem busca quer achar em qualquer assunto: a busca ignora o que está marcado à esquerda.
  const shown = models.filter(({ recipe, step }) => {
    if (words.length === 0) return topics.find((t) => t.id === topic)?.recipes.includes(recipe.id);
    const hay = plain(`${recipe.title} ${recipe.desc} ${ruleTextPlain(text(step, undefined))}`);
    return words.every((w) => hay.includes(w));
  });

  return (
    <>
      <PageHeader back={{ label: 'Voltar para Automações', to: '/automacoes' }} title="Nova regra" subtitle="Escolha a frase mais parecida com o que você quer. Dá para mudar tudo antes de salvar." />
      <div className="rule-gallery">
        <nav className="rule-topics" aria-label="Assuntos">
          {topics.map((t) => (
            <button key={t.id} type="button" className={!query && topic === t.id ? 'is-active' : ''} aria-current={!query && topic === t.id ? 'true' : undefined} onClick={() => { setTopic(t.id); setQuery(''); }}>
              {t.label} <span>{t.count}</span>
            </button>
          ))}
        </nav>
        <div className="rule-gallery-main">
          <SearchBox value={query} onChange={setQuery} placeholder="O que você quer automatizar?" />
          <ul className="rule-models">
            <li><button type="button" className="rule-model is-blank" onClick={onBlank}><Plus size={22} /> <strong>Começar do zero</strong></button></li>
            {shown.map(({ recipe, step }) => (
              <li key={recipe.id}>
                <button type="button" className="rule-model" onClick={() => onPick(recipe.id)}>
                  <strong>{recipe.title}</strong>
                  <RuleSentence text={text(step, undefined)} />
                  <span className="rule-model-use">Usar modelo</span>
                </button>
              </li>
            ))}
          </ul>
          {shown.length === 0 && <EmptyState title="Nenhum modelo com essas palavras">Comece do zero e monte a frase do seu jeito.</EmptyState>}
        </div>
      </div>
    </>
  );
}
