import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const phones = process.argv.includes('--phones');
const port = Number(process.env.PORT ?? 4480);
const networks = networkInterfaces();
const address =
  process.env.ADDRESS ??
  [networks.en0, ...Object.values(networks)]
    .flatMap((addresses) => addresses ?? [])
    .find(({ family, internal }) => family === 'IPv4' && !internal)?.address;
if (phones && !address) throw new Error('This Mac has no network address. Connect it to Wi-Fi.');
const base = `http://${phones ? address : '127.0.0.1'}:${port}`;

const lists = {
  1: { give: ['菅原もも L3', '菅原もも L7', '塙有咲 L9'], want: ['勝野里奈 L5', '勝野里奈 L8'] },
  2: { give: ['勝野里奈 L5', '安藤鈴菜 L4'], want: ['菅原もも L3', '塙有咲 L9', '塙有咲 L1'] }
};
const codeSizes = { 1: 200, 2: 454 };
const filler = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  .map((part) => createHash('sha512').update(String(part)).digest('base64url'))
  .join('');
const link = (phone) => `${base}/#l=${phone}.${filler}`.slice(0, codeSizes[phone]);

const image = async (text) =>
  (
    await promisify(execFile)('swift', [path.join(import.meta.dirname, 'qr.swift'), text], {
      encoding: 'buffer',
      maxBuffer: 5_000_000
    })
  ).stdout;
const codes = Object.fromEntries(
  await Promise.all(
    Object.entries({ start: `${base}/`, 1: link('1'), 2: link('2') }).map(async ([name, text]) => [
      `/code/${name}.png`,
      await image(text)
    ])
  )
);

createServer(async (request, response) => {
  const { pathname } = new URL(request.url, base);
  const page = { '/': 'phone.html', '/mac': 'mac.html' }[pathname];
  const listSeen = /l=|l%3D/i.test(request.url);
  console.log(`${pathname} | list part seen by the server: ${listSeen ? 'YES' : 'no'}`);
  const send = (type, body) => {
    response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    response.end(body);
  };
  if (codes[pathname]) return send('image/png', codes[pathname]);
  if (page) {
    const html = await readFile(path.join(import.meta.dirname, page), 'utf8');
    return send(
      'text/html; charset=utf-8',
      html.replace("'DATA'", JSON.stringify({ lists, links: { 1: link('1'), 2: link('2') } }))
    );
  }
  response.writeHead(404).end();
}).listen(port, phones ? '0.0.0.0' : '127.0.0.1', () =>
  console.log(`Open ${base}/mac on this Mac${phones ? ' and scan its code with both phones' : ''}.`)
);
