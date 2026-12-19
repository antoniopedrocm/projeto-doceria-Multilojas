const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {test} = require('node:test');

test('lookup records visit only, returns the current profile, and never recreates a removed client', async () => {
  const source = fs.readFileSync(process.env.DOCERIA_LOOKUP_CANDIDATE, 'utf8');
  const range = (first, last) => {
    const start = source.indexOf(first), end = source.indexOf(last, start + first.length);
    assert.ok(start >= 0 && end > start);
    return source.slice(start, end);
  };
  const current = {nome:'Current fixture', telefone:'62000000000', lojaId:'matriz', enderecos:[{id:'new', complemento:'current'}]};
  let exists = true, writes = 0, audits = 0;
  const doc = {id:'fixture'};
  class HttpsError extends Error {
    constructor(code, message) { super(message); this.code = code; }
  }
  const context = {
    HttpsError, LOOKUP_CLIENT_ALLOWED_ORIGINS: [],
    exports: {}, onCall: (_, fn) => fn,
    normalizePhoneNumber: value => value,
    hashForPrivacy: () => 'fixture-hash',
    getStoreRef: () => ({get: async () => ({exists: true})}),
    enforcePhoneLookupRateLimit: async () => {},
    findClientByNormalizedPhone: async () => ({id:doc.id, data:{nome:'Stale fixture', enderecos:[{id:'old'}]}}),
    getClientsCollection: () => ({doc: () => doc}),
    buildSafeClientPayload: data => ({nome:data.nome, enderecos:data.enderecos}),
    admin: {firestore: {FieldValue: {
      serverTimestamp: () => 'timestamp',
      arrayUnion: value => ({union:value})
    }}},
    db: {
      collection: () => ({add: async () => {audits++;}}),
      runTransaction: async fn => fn({
        get: async () => ({exists, data: () => structuredClone(current)}),
        set: (ref, data, options) => {
          assert.equal(ref, doc); assert.equal(options.merge, true);
          assert.deepEqual(Object.keys(data).sort(), ['atualizadoEm','lojaId','lojasVisitadas']);
          assert.equal(data.lojaId, 'matriz');
          assert.equal(data.lojasVisitadas.union, 'garavelo');
          writes++;
        }
      })
    },
    logger: {error: () => {}}
  };
  vm.runInNewContext(range('const upsertClientDocument =','// Rota para buscar todos os produtos ativos') +
    range('exports.lookupClientByPhone =','\n});') + '\n});', context);
  const request = {data:{telefone:'62000000000', lojaId:'garavelo'}};
  const result = await context.exports.lookupClientByPhone(request);
  assert.equal(result.client.nome, current.nome);
  assert.equal(result.client.enderecos[0].id, 'new');
  assert.equal(writes, 1);
  assert.equal(audits, 1);
  exists = false;
  await assert.rejects(() => context.exports.lookupClientByPhone(request), error => error.code === 'not-found');
  assert.equal(writes, 1);
  assert.equal(audits, 1);
});
