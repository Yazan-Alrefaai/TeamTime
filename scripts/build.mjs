// Copies app/ to dist/ and stamps the offline worker with a version and the list of files.

import { createHash } from 'node:crypto';
import { cp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

const SOURCE = 'app';
const OUT = 'dist';
// team.json is always read from the network, so changing it alone doesn't make a new app version.
const NOT_CACHED = ['sw.js', 'team.json'];

await rm(OUT, { recursive: true, force: true });
await cp(SOURCE, OUT, { recursive: true });

const files = (await readdir(OUT, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => relative(OUT, join(entry.parentPath, entry.name)).split(sep).join('/'))
  .filter((file) => !NOT_CACHED.includes(file))
  .sort();

const read = (file) => readFile(join(OUT, file));
const hash = createHash('sha256').update(await read('sw.js'));
for (const file of files) hash.update(file).update(await read(file));
const version = hash.digest('hex').slice(0, 8);

async function stamp(file, replacements) {
  let text = await readFile(join(OUT, file), 'utf8');
  for (const [from, to] of replacements) {
    if (!text.includes(from)) throw new Error(`${file} no longer contains ${from}`);
    text = text.replace(from, () => to);
  }
  await writeFile(join(OUT, file), text);
}

await stamp('index.html', [['name="version" content="dev"', `name="version" content="${version}"`]]);
// Hashed after the stamp above, so the page's hash is that of the page as served.
const integrity = async (file) => `sha256-${createHash('sha256').update(await read(file)).digest('base64')}`;
const list = await Promise.all(files.map(async (file) => [file === 'index.html' ? './' : file, await integrity(file)]));
await stamp('sw.js', [['__VERSION__', version], ["['__FILES__']", JSON.stringify(list)]]);

console.log(`Built version ${version} with ${files.length} files in ${OUT}/`);
