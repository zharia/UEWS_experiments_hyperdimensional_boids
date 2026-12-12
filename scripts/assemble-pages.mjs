import { cp, mkdir, readdir, stat } from 'node:fs/promises';
import { resolve } from 'node:path';

const siteDirectory = resolve('site-dist');
const outputDirectory = resolve('dist');
const simulationEntry = resolve(outputDirectory, 'simulation', 'index.html');

if (!(await stat(simulationEntry).catch(() => null))) {
  throw new Error('Missing reusable simulation build at dist/simulation/index.html');
}

await mkdir(outputDirectory, { recursive: true });
for (const name of await readdir(siteDirectory)) {
  await cp(resolve(siteDirectory, name), resolve(outputDirectory, name), { recursive: true });
}

console.log('Assembled Astro website and reusable simulation artifact into dist/.');
