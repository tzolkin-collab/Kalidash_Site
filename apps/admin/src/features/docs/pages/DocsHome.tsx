import { ArrowRight } from 'lucide-react';
import { BOOK_PARTS, DEV_DOCS, TEAM_DOCS, chapterMark, getDocById } from '../data';
import { CRM_VIDEOS } from '../data/crmVideoDocs';
import type { DocSection } from '../data/types';
import { VideoPlaylist } from './DocsVideo';

function Chapters({ docs, onOpen }: { docs: DocSection[]; onOpen: (doc: DocSection) => void }) {
  return (
    <ol className="dbook-chapters">
      {docs.map((doc) => (
        <li key={doc.id}>
          <button type="button" onClick={() => onOpen(doc)}>
            <span className="dbook-num">{chapterMark(doc)}</span>
            <span className="dbook-chapter">{doc.title}</span>
            <span className="dbook-dots" aria-hidden="true" />
            <span className="dbook-time">{doc.readingTime}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/** Abertura da Documentação como livro: a capa com a pintura da marca, o sumário numerado e as aulas do CRM. */
export default function DocsHome({ onOpen }: { onOpen: (doc: DocSection) => void }) {
  return (
    <div className="dbook">
      <div className="dbook-spread">
        <div className="dbook-stand">
          <div className="dbook-cover">
            <img src="/documentacao/escola.webp" alt="Releitura da Escola de Atenas, com filósofos e máquinas estudando juntos" />
            <h1>A escola do Kalidash</h1>
            <p>Manual da equipe, com dez aulas em vídeo</p>
            <button type="button" onClick={() => onOpen(getDocById('guia-equipe'))}>
              Começar a ler <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>

        <nav className="dbook-contents" aria-labelledby="dbook-contents-title">
          <h2 id="dbook-contents-title">Sumário</h2>
          {BOOK_PARTS.map(({ group, numeral, line }) => (
            <section key={group} className="dbook-part">
              {numeral && <h3>Parte {numeral}. {group}</h3>}
              {numeral && <p>{line}</p>}
              <Chapters docs={TEAM_DOCS.filter((d) => d.group === group)} onOpen={onOpen} />
            </section>
          ))}
          <section className="dbook-part">
            <h3>Apêndice técnico</h3>
            <p>Para quem mexe no código ou liga outro sistema.</p>
            <Chapters docs={DEV_DOCS} onOpen={onOpen} />
          </section>
        </nav>
      </div>

      <section className="dbook-lessons" aria-labelledby="dbook-lessons-title">
        <h2 id="dbook-lessons-title">Do lead ao cliente, em dez aulas</h2>
        <VideoPlaylist items={CRM_VIDEOS} />
      </section>
    </div>
  );
}
