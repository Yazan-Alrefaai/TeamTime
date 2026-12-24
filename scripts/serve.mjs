// A small local server: node scripts/serve.mjs <folder> [path, like /TeamTime/] [port]

import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

/**
 * A server for the files in `folder`, at the path `base`. `change(name, body)` can return another body for a
 * file, or a body for one that doesn't exist, at once or later. The browser tests use it.
 */
export function fileServer(folder, base = '/', change = (name, body) => body) {
  const root = resolve(folder);
  return createServer(async (request, response) => {
    let path;
    try {
      path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    } catch {
      response.writeHead(400, { 'content-type': 'text/plain' }).end('Bad address');
      return;
    }
    const wanted = path.startsWith(base) ? path.slice(base.length) : null;
    const name = wanted === '' || wanted?.endsWith('/') ? `${wanted}index.html` : wanted;
    const file = resolve(root, name ?? 'not-found');
    const inside = name !== null && file.startsWith(root + sep);
    const body = inside ? await change(name, await readFile(file).catch(() => null)) : null;
    if (body === null) response.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
    else response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' }).end(body);
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const base = process.argv[3] ?? '/';
  const port = Number(process.argv[4] ?? process.env.PORT ?? 4173);
  fileServer(process.argv[2] ?? 'app', base).listen(port, 'localhost', () => console.log(`TeamTime is at http://localhost:${port}${base}`));
}
