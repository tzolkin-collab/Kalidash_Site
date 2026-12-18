/** Som escolhido na ação "Notificar alguém da equipe". Vai no fim do detalhe: `destino|mensagem|som:suave`. Sem o sufixo, vale a preferência global. */
export type SomAcao = 'padrao' | 'suave' | 'alerta' | 'mudo';

export const SOM_OPCOES: { id: SomAcao; label: string }[] = [
  { id: 'padrao', label: 'Padrão' },
  { id: 'suave', label: 'Suave' },
  { id: 'alerta', label: 'Alerta' },
  { id: 'mudo', label: 'Sem som' },
];

const SUFIXO = /\|som:([a-z]+)$/;

/** Separa o detalhe em destino, mensagem e som. `padrao` quando não há som escolhido. */
export function parseNotifyDetail(detail: string): { target: string; message: string; sound: SomAcao } {
  const m = SUFIXO.exec(detail);
  const known = m && SOM_OPCOES.some((o) => o.id === m[1] && o.id !== 'padrao') ? (m[1] as SomAcao) : 'padrao';
  const rest = m ? detail.slice(0, m.index) : detail;
  const [target = '', ...msg] = rest.split('|');
  return { target, message: msg.join('|'), sound: known };
}

/** Monta o detalhe; som padrão não grava sufixo (compatível com regras antigas e com a API). */
export function buildNotifyDetail(target: string, message: string, sound: SomAcao): string {
  const clean = message.replace(/\|/g, '').trim();
  if (sound === 'padrao') return clean ? `${target}|${clean}` : target;
  return `${target}|${clean}|som:${sound}`;
}
