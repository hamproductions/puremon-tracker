import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isBuiltin } from 'node:module';

const root = path.resolve(import.meta.dirname, '..');
const sourceDir = path.join(root, 'netlify/functions');
const outputDir = path.join(root, '.netlify/functions-prepared');
const optionalImports = new Set(['pg-native', '@opentelemetry/api']);
await mkdir(outputDir, { recursive: true });
const manifest = {};
for (const entry of (await readdir(sourceDir)).filter((name) => name.endsWith('.mjs')).sort()) {
  const name = path.basename(entry, '.mjs');
  const directory = path.join(outputDir, name);
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { recursive: true });
  const outputFile = path.join(directory, `${name}.mjs`);
  const result = await build({
    entryPoints: [path.join(sourceDir, entry)],
    outfile: outputFile,
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
    minify: true,
    sourcemap: false,
    metafile: true,
    banner: {
      js:
        `/* ${process.env.DEPLOY_STAMP ?? ''} */` +
        "import { createRequire as __createRequire } from 'node:module';const require=__createRequire(import.meta.url);"
    },
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'warning',
    logOverride: { 'ignored-bare-import': 'silent' }
  });
  const externalImports = Object.values(result.metafile.outputs).flatMap((output) =>
    output.imports
      .filter((item) => item.external && !isBuiltin(item.path) && !optionalImports.has(item.path))
      .map((item) => item.path)
  );
  if (externalImports.length) {
    throw new Error(`Function ${name} has unbundled dependencies: ${externalImports.join(', ')}`);
  }
  const zipFile = path.join(outputDir, `${name}.zip`);
  await rm(zipFile, { force: true });
  const assets = [];
  if (name === 'setlist-image') {
    for (const [source, target] of [
      ['assets/og/NotoSansCJKjp-Regular.otf', 'og-font.otf'],
      ['assets/og/OFL.txt', 'OFL.txt'],
      ['node_modules/@resvg/resvg-wasm/index_bg.wasm', 'resvg.wasm']
    ]) {
      const output = path.join(directory, target);
      await copyFile(path.join(root, source), output);
      assets.push(output);
    }
  }
  execFileSync('/usr/bin/zip', ['-j', '-q', zipFile, outputFile, ...assets]);
  const bytes = await readFile(zipFile);
  const schedule = (await readFile(path.join(sourceDir, entry), 'utf8')).match(
    /schedule:\s*'([^']+)'/
  )?.[1];
  manifest[name] = {
    path: path.relative(root, zipFile),
    sha256: createHash('sha256').update(bytes).digest('hex'),
    runtime: 'js',
    bytes: bytes.length,
    ...(schedule ? { schedule } : {}),
    invocationMode: name.endsWith('-background') ? 'background' : 'buffered'
  };
}
await writeFile(path.join(outputDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
process.stdout.write(`${JSON.stringify(manifest)}\n`);
