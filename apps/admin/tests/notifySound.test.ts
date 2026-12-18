import test from 'node:test';
import assert from 'node:assert/strict';
import { buildNotifyDetail, parseNotifyDetail } from '../src/shared/lib/notifySound.ts';
import { avisosStore, clearAll, playNotificationSound, pushNotificacao } from '../src/shared/lib/notify.ts';

test('detalhe antigo continua valendo e usa o som padrão', () => {
  assert.deepEqual(parseNotifyDetail('Toda a equipe|Lead novo'), { target: 'Toda a equipe', message: 'Lead novo', sound: 'padrao' });
  assert.deepEqual(parseNotifyDetail('Carol'), { target: 'Carol', message: '', sound: 'padrao' });
});

test('som escolhido vai no sufixo e volta no parse', () => {
  const d = buildNotifyDetail('Carol', 'Olá', 'alerta');
  assert.equal(d, 'Carol|Olá|som:alerta');
  assert.deepEqual(parseNotifyDetail(d), { target: 'Carol', message: 'Olá', sound: 'alerta' });
  const semMsg = buildNotifyDetail('Carol', '', 'mudo');
  assert.deepEqual(parseNotifyDetail(semMsg), { target: 'Carol', message: '', sound: 'mudo' });
});

test('som padrão não grava sufixo', () => {
  assert.equal(buildNotifyDetail('Carol', 'Olá', 'padrao'), 'Carol|Olá');
  assert.equal(buildNotifyDetail('Carol', '', 'padrao'), 'Carol');
});

test('notificação com som escolhido segue na caixa e não quebra sem áudio', () => {
  clearAll();
  pushNotificacao('Aviso', 'x', undefined, 'mudo');
  assert.equal(avisosStore.get().length, 1);
  assert.doesNotThrow(() => playNotificationSound('notificacao', true, 'suave'));
});
