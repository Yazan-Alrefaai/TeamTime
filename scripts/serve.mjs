// A small local server: node scripts/serve.mjs <folder> [path, like /TeamTime/] [port]

import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

const root = resolve(process.argv[2] ?? 'app');
const base = process.argv[3] ?? '/';
const port = Number(process.argv[4] ?? process.env.PORT ?? 4173);

createServer(async (request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const wanted = path.startsWith(base) ? path.slice(base.length) : null;
  const file = resolve(root, wanted === '' || wanted?.endsWith('/') ? `${wanted}index.html` : wanted ?? 'not-found');
  try {
    if (wanted === null || !file.startsWith(root + sep)) throw new Error('outside the folder');
    const body = await readFile(file);
    response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
    response.end(body);
  } catch {
    response.writeHead(404, { 'content-type': 'text/plain' });
    response.end('Not found');
  }
}).listen(port, 'localhost', () => console.log(`TeamTime is at http://localhost:${port}${base}`));
