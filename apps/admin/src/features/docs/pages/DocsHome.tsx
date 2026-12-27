import { ArrowRight } from 'lucide-react';
import { DEV_DOCS, TEAM_DOCS, getDocById } from '../data';
import { CRM_VIDEO_DOC, CRM_VIDEOS } from '../data/crmVideoDocs';
import type { DocSection } from '../data/types';
import { VideoPlaylist } from './DocsVideo';
import { groupArt } from './docsArt';

// Uma frase por área, dita do ponto de vista de quem trabalha nela.
const AREAS: { group: string; line: string }[] = [
  { group: 'CRM & Vendas', line: 'Para quem atende, qualifica e fecha.' },
  { group: 'Marketing & Métricas', line: 'Para quem precisa saber de onde vem cada lead.' },
  { group: 'Conteúdo & Conexões', line: 'Para quem publica, conecta páginas e deixa o Kalidash trabalhar sozinho.' },
];

function Chapters({ docs, onOpen }: { docs: DocSection[]; onOpen: (doc: DocSection) => void }) {
  return (
    <ul className="dhome-chapters">
      {docs.map((doc) => (
        <li key={doc.id}>
          <button type="button" onClick={() => onOpen(doc)}>
            <span className="dhome-chapter-title">{doc.title}</span>
            <span className="dhome-chapter-time">{doc.readingTime}</span>
            <span className="dhome-chapter-sub">{doc.subtitle}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Abertura da Documentação: a pintura da marca, a série do CRM e o índice por área. */
export default function DocsHome({ onOpen }: { onOpen: (doc: DocSection) => void }) {
  const start = getDocById('guia-equipe');
  return (
    <div className="dhome">
      <header className="dhome-hero">
        <div className="dhome-hero-text">
          <h1>A escola do Kalidash</h1>
          <p>O que a equipe precisa para trabalhar aqui dentro: dez aulas curtas de CRM e um capítulo para cada assunto.</p>
          <button type="button" className="dhome-cta" onClick={() => onOpen(start)}>
            Primeiro dia? Comece por aqui <ArrowRight size={15} aria-hidden="true" />
          </button>
        </div>
        <img src="/documentacao/escola.webp" alt="Releitura da Escola de Atenas, com filósofos e máquinas estudando juntos" />
      </header>

      <div className="dhome-body">
        <section className="dhome-series" aria-labelledby="dhome-series-title">
          <h2 id="dhome-series-title">Do lead ao cliente, em dez aulas</h2>
          <VideoPlaylist items={CRM_VIDEOS} />
        </section>

        {AREAS.map(({ group, line }) => {
          const docs = TEAM_DOCS.filter((d) => d.group === group && d.id !== CRM_VIDEO_DOC.id);
          return (
            <section key={group} className="dhome-area">
              <div className="dhome-area-head">
                <img src={groupArt(docs[0])} alt="" loading="lazy" />
                <h2>{group}</h2>
                <p>{line}</p>
              </div>
              <Chapters docs={docs} onOpen={onOpen} />
            </section>
          );
        })}

        <section className="dhome-area">
          <div className="dhome-area-head">
            <img src={groupArt(DEV_DOCS[0])} alt="" loading="lazy" />
            <h2>API e desenvolvimento</h2>
            <p>Para quem mexe no código ou liga outro sistema.</p>
          </div>
          <Chapters docs={DEV_DOCS} onOpen={onOpen} />
        </section>
      </div>
    </div>
  );
}
