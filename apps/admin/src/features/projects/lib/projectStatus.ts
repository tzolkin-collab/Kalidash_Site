import type { ApiProject } from './connectSync';

// Situação de um projeto conectado, em uma palavra e com o próximo passo. Pura: testada em tests/projectStatus.test.ts.

/** O site da Kalidash (apps/api/public_site_project.go): a captura dele é própria e não usa chave nem seletor. */
export const SITE_PROJECT_ID = 'site-kalidash';

export type ProjectStep = 'pipeline' | 'key' | 'form';
export type ProjectStatus = { tone: 'success' | 'info' | 'warning' | 'danger'; label: string; hint?: string; step?: ProjectStep };

type StatusInput = Pick<ApiProject, 'id' | 'pipelineId' | 'submissions'> & { forms: unknown[] };

/** `keys` são as chaves ativas do projeto; undefined = a lista de chaves não carregou, e aí nada se afirma sobre elas. */
export function projectStatus(p: StatusInput, keys: { env?: string }[] | undefined): ProjectStatus {
  if (!p.pipelineId) return { tone: 'danger', label: 'Sem funil', hint: 'Os envios estão sendo recusados: escolha o funil que recebe os leads.', step: 'pipeline' };
  if (p.id !== SITE_PROJECT_ID) {
    if (keys && keys.length === 0) return { tone: 'warning', label: 'Falta a chave', hint: 'Sem uma chave ativa, a página não consegue enviar. Emita a chave do snippet e cole a tag no site.', step: 'key' };
    if (p.forms.length === 0 && p.submissions === 0) return { tone: 'warning', label: 'Falta o formulário', hint: 'O connect.js só observa os formulários cadastrados. Informe o seletor do formulário da página.', step: 'form' };
    if (keys && keys.every((k) => k.env === 'test')) return { tone: 'warning', label: 'Só em teste', hint: 'A única chave ativa é de teste: os leads chegam com a etiqueta Teste. Emita a chave de produção para valer.', step: 'key' };
  }
  if (p.submissions === 0) return { tone: 'info', label: 'Aguardando envio', hint: p.id === SITE_PROJECT_ID ? undefined : 'Está tudo configurado. Com a tag na página, faça um envio de teste para conferir.' };
  return { tone: 'success', label: 'Recebendo' };
}

/** Endereço curto para ler numa lista: sem protocolo, sem www e sem a barra final. */
export const shortUrl = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '');
