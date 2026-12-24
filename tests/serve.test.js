import assert from 'node:assert/strict';
import { request } from 'node:http';
import { test } from 'node:test';
import { fileServer } from '../scripts/serve.mjs';

test('an address that can’t be read gets an answer, and the server goes on', async (t) => {
  const server = fileServer('app', '/TeamTime/');
  await new Promise((done) => { server.listen(0, 'localhost', done); });
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  // Not with fetch, which would tidy up the address first.
  const get = (path) => new Promise((done, failed) => {
    request({ host: 'localhost', port: server.address().port, path }, (response) => {
      response.resume();
      done(response.statusCode);
    }).on('error', failed).end();
  });
  assert.equal(await get('/TeamTime/%E0%A4%A'), 400);
  assert.equal(await get('//'), 400);
  assert.equal(await get('/TeamTime/nothing.txt'), 404);
  assert.equal(await get('/TeamTime/team.json'), 200);
});
