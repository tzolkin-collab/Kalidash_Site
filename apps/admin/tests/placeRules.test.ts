import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeChannels, networkImage, networksOf, placeInput, placeSlug } from '../src/features/traffic/lib/placeRules.ts';

const FIXED = [
  { id: 'ig-bio', network: 'Instagram', place: 'Link da bio', source: 'instagram', medium: 'social', content: 'bio' },
  { id: 'wa-grupo', network: 'WhatsApp', place: 'Grupo', source: 'whatsapp', medium: 'messaging', content: 'grupo' },
];

test('nome vira pedaço de UTM sem acento nem "_"', () => {
  assert.equal(placeSlug('  Grupo VIP de Clientes '), 'grupo-vip-de-clientes');
  assert.equal(placeSlug('Comunicação_Interna!'), 'comunicacao-interna');
});

test('rede existente mantém a UTM; rede nova ganha uma', () => {
  assert.deepEqual(placeInput({ name: 'Instagram', source: 'instagram' }, 'Close friends', 'social', ''),
    { network: 'Instagram', place: 'Close friends', source: 'instagram', medium: 'social', content: 'close-friends', imageUrl: '' });
  assert.equal(placeInput({ name: 'Parceiro Ação' }, 'Newsletter', 'email', 'https://x/f.png').source, 'parceiro-acao');
});

test('junta fixos e cadastrados sem repetir', () => {
  const all = mergeChannels(FIXED, [
    { id: 'p1', network: 'Instagram', place: 'Close friends', source: 'instagram', medium: 'social', content: 'close-friends', imageUrl: '' },
    { id: 'p2', network: 'Instagram', place: 'Bio (de novo)', source: 'instagram', medium: 'social', content: 'bio', imageUrl: '' },
    { id: 'p3', network: 'Parceiro X', place: 'Newsletter', source: 'parceiro-x', medium: 'email', content: 'newsletter', imageUrl: 'https://x/f.png' },
  ]);
  assert.deepEqual(all.map((c) => c.id), ['ig-bio', 'wa-grupo', 'pl-p1', 'pl-p3']);
  assert.deepEqual(networksOf(all), [{ name: 'Instagram', source: 'instagram' }, { name: 'WhatsApp', source: 'whatsapp' }, { name: 'Parceiro X', source: 'parceiro-x' }]);
  assert.equal(networkImage(all, 'parceiro-x'), 'https://x/f.png');
  assert.equal(networkImage(all, 'instagram'), undefined);
});
