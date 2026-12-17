import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { validate } from '../../../data/api/contract.js';
import { allDefaultDraft, allOnDraft, changedCount, changedOf, patchOf, tickedOf } from '../features.js';

// The "Functions" window of the Doctors table: what a box shows, what Save sends, and the mock's answers in the
// contract's shapes (GET /features, GET / PUT /doctors/:pid/features, featuresChanged in /doctors).

const item = (id, byDefault, override = null) => ({ id, label: id, who: ['all'], byDefault, override, on: override ?? byDefault });

test('Save sends only the boxes changed in the window: back to the specialty as null, otherwise true / false', () => {
  const items = [item('a', true), item('b', false), item('c', true, false), item('d', false)];
  assert.deepEqual(patchOf(items, {}), {});
  assert.deepEqual(patchOf(items, { a: false, b: true, c: true, d: true }), { a: false, b: true, c: null, d: true });
  assert.deepEqual(patchOf(items, { a: true, c: false }), {}, 'ticked twice: nothing to send');
  assert.equal(tickedOf(items[2], {}), false);
  assert.equal(changedOf(items[2], {}), true);
  assert.equal(changedOf(items[2], { c: true }), false);
  assert.equal(changedCount(items, {}), 1);
  assert.equal(changedCount(items, { b: true, d: true }), 3);
  assert.equal(changedCount(items, allDefaultDraft(items)), 0);
  assert.deepEqual(patchOf(items, allDefaultDraft(items)), { c: null });
  assert.deepEqual(patchOf(items, allOnDraft(items)), { b: true, c: null, d: true }, 'all on: what is on by the specialty goes back to it');
});

const MOCK = fileURLToPath(new URL('../../../../dev/mock-server.js', import.meta.url));
const PREFIX = '/api/admin/v2';
const freePort = () =>
  new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

test('the mock answers the functions routes in the contract shapes, and a change shows in the doctors list', async () => {
  const port = await freePort();
  const child = spawn(process.execPath, [MOCK], { env: { ...process.env, MOCK_PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('the mock did not start')), 10000);
      child.stdout.on('data', (chunk) => {
        if (String(chunk).includes('Mock admin API v2')) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.once('exit', (code) => reject(new Error(`the mock stopped (${code})`)));
    });
    const call = async (method, route, body) => {
      const response = await fetch(`http://127.0.0.1:${port}${PREFIX}${route}`, {
        method,
        headers: { 'x-admin-secret': 'dev', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: response.status, json: await response.json() };
    };

    const catalogue = await call('GET', '/features');
    assert.equal(catalogue.status, 200);
    assert.ok(validate('featureCatalogue', catalogue.json.data).ok);

    const doctors = (await call('GET', '/doctors')).json.data;
    assert.ok(validate('doctors', doctors).ok);
    const one = doctors.doctors.find((d) => d.exists.auth && d.specialization);
    assert.equal(one.featuresChanged, 0);

    const before = await call('GET', `/doctors/${one.pid}/features`);
    assert.equal(before.status, 200);
    assert.ok(validate('doctorFeatures', before.json.data).ok, JSON.stringify(validate('doctorFeatures', before.json.data).errors));
    const first = before.json.data.items[0];
    const after = await call('PUT', `/doctors/${one.pid}/features`, { features: { [first.id]: !first.on } });
    assert.equal(after.status, 200);
    assert.ok(validate('doctorFeatures', after.json.data).ok);
    assert.equal(after.json.data.changed, 1);
    assert.equal(after.json.data.items[0].override, !first.on);
    assert.equal((await call('GET', '/doctors')).json.data.doctors.find((d) => d.pid === one.pid).featuresChanged, 1);

    const back = await call('PUT', `/doctors/${one.pid}/features`, { features: { [first.id]: null } });
    assert.equal(back.json.data.changed, 0);
    assert.equal((await call('PUT', `/doctors/${one.pid}/features`, { features: { nope: true } })).status, 400);
    assert.equal((await call('GET', '/doctors/p_unknown/features')).status, 404);
  } finally {
    child.kill();
  }
});
