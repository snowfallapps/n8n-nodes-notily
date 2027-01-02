const assert = require('node:assert/strict');
const test = require('node:test');
const { Notily } = require('../dist/nodes/Notily/Notily.node.js');
const { NotilyApi } = require('../dist/credentials/NotilyApi.credentials.js');

const exampleReceipt = {
  id: '0123456789abcdef0123456789abcdef',
  status: 'accepted',
  to: [{ status: 'accepted', kind: 'mobile', delivery_state: 'awaiting_recipient', encryption: 'server_readable' }],
};

function context(values, responder, continueOnFail = false) {
  const requests = [];
  return {
    requests,
    getInputData: () => values.map(() => ({ json: {} })),
    getNodeParameter: (name, index, fallback) => values[index][name] ?? fallback,
    getNode: () => ({ name: 'Notily', type: 'n8n-nodes-notily.notily', typeVersion: 1, position: [0, 0], parameters: {} }),
    continueOnFail: () => continueOnFail,
    helpers: { httpRequestWithAuthentication: async function (credential, request) {
      requests.push({ credential, request });
      return responder(request);
    } },
  };
}

function item(overrides = {}) {
  return { endpoints: 'My Phone', topics: '', title: 'Build complete', content: 'All done', additionalFields: {}, ...overrides };
}

test('credential test is authenticated, fixed and read-only', () => {
  const credential = new NotilyApi();
  assert.equal(credential.name, 'notilyApi');
  assert.match(credential.authenticate.properties.headers.Authorization, /Bearer/);
  assert.equal(credential.test.request.baseURL, 'https://api.notily.app');
  assert.equal(credential.test.request.url, '/api/v1/attachments/limits');
  assert.equal(credential.test.request.method, 'GET');
  assert.equal(credential.properties[0].typeOptions.password, true);
});

test('endpoint and topic names/IDs, Unicode, optional stable key and actual receipt', async () => {
  const ctx = context([item({
    endpoints: ' Welcome, Phone \n550e8400-e29b-41d4-a716-446655440000',
    topics: 'Deployments\r\n550e8400-e29b-41d4-a716-446655440001',
    title: '  Ready 🚀  ',
    content: '  中文\nhello  ',
    additionalFields: { idempotencyKey: 'deploy-42' },
  })], () => ({ statusCode: 202, body: exampleReceipt }));
  const [[output]] = await new Notily().execute.call(ctx);
  assert.equal(ctx.requests.length, 1);
  assert.deepEqual(ctx.requests[0].request.body, {
    to: ['Welcome, Phone', '550e8400-e29b-41d4-a716-446655440000', 'topic-name:Deployments', 'topic:550e8400-e29b-41d4-a716-446655440001'],
    title: 'Ready 🚀',
    content: '  中文\nhello  ',
  });
  assert.equal(ctx.requests[0].credential, 'notilyApi');
  assert.equal(ctx.requests[0].request.headers['Idempotency-Key'], 'deploy-42');
  assert.equal(ctx.requests[0].request.disableFollowRedirect, true);
  assert.deepEqual(output.json, exampleReceipt);
  assert.deepEqual(output.pairedItem, { item: 0 });
});

test('partial delivery is returned unchanged without retry', async () => {
  const receipt = { ...exampleReceipt, status: 'delivery_errors',
    to: [...exampleReceipt.to, { status: 'failed', code: 'offline', kind: 'cli', encryption: 'server_readable' }] };
  const ctx = context([item()], () => ({ statusCode: 202, body: receipt }));
  const [[output]] = await new Notily().execute.call(ctx);
  assert.deepEqual(output.json, receipt);
  assert.equal(ctx.requests.length, 1);
});

test('an unconfirmed send remains distinguishable from rejection', async () => {
  for (const [code, message] of [
    ['request_in_progress', /still in progress/],
    ['send_outcome_unknown', /Could not confirm/],
  ]) {
    const ctx = context([item()], () => ({ statusCode: 409, body: { code } }), true);
    const [[output]] = await new Notily().execute.call(ctx);
    assert.match(output.json.error, message);
    assert.equal(output.json.httpStatus, 409);
    assert.equal(ctx.requests.length, 1);
  }
});

test('all failed receipt is a node error, still available if continuing', async () => {
  const receipt = { ...exampleReceipt, status: 'delivery_errors', to: [{ status: 'failed', kind: 'cli', code: 'offline' }] };
  let ctx = context([item()], () => ({ statusCode: 503, body: receipt }));
  await assert.rejects(() => new Notily().execute.call(ctx), /HTTP 503/);
  assert.equal(ctx.requests.length, 1);
  ctx = context([item()], () => ({ statusCode: 503, body: receipt }), true);
  const [[output]] = await new Notily().execute.call(ctx);
  assert.equal(output.json.httpStatus, 503);
  assert.deepEqual(output.json.response, receipt);
  assert.equal(ctx.requests.length, 1);
});

test('authentication rejection and transport failure are not silently accepted', async () => {
  let ctx = context([item()], () => ({ statusCode: 401, body: { code: 'invalid_token' } }));
  await assert.rejects(() => new Notily().execute.call(ctx), /HTTP 401/);
  ctx = context([item()], () => { throw new Error('Sensitive transport configuration'); });
  await assert.rejects(() => new Notily().execute.call(ctx), error => error.message.includes('Could not confirm') && !error.message.includes('Sensitive'));
  assert.equal(ctx.requests.length, 1);
});

test('local validation rejects invalid input before any requests; accepts title-only/content-only', async () => {
  for (const bad of [
    item({ endpoints: '', topics: '' }),
    item({ endpoints: 'topic:unwanted' }),
    item({ title: ' ', content: ' ' }),
    item({ title: '🚀'.repeat(201) }),
    item({ content: 'a'.repeat(1001) }),
    item({ additionalFields: { idempotencyKey: 'one two' } }),
  ]) {
    const ctx = context([bad], () => { throw new Error('unexpected request'); });
    await assert.rejects(() => new Notily().execute.call(ctx));
    assert.equal(ctx.requests.length, 0);
  }
  const ctx = context([item({ title: '', content: 'body' }), item({ title: 'title', content: '' })], () => ({ statusCode: 202, body: exampleReceipt }));
  const [outputs] = await new Notily().execute.call(ctx);
  assert.equal(outputs.length, 2);
  assert.deepEqual(outputs.map(out => out.pairedItem), [{item:0},{item:1}]);
  assert.ok(ctx.requests.every(({ request }) => !Object.hasOwn(request.headers,'Idempotency-Key')));
});
