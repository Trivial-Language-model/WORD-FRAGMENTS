import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const host = '127.0.0.1';
const port = 8080;
const address = `http://${host}:${port}/`;
const root = fileURLToPath(new URL('.', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json' };

const server = createServer(async (request, response) => {
  try {
    let path = decodeURIComponent(new URL(request.url, address).pathname);
    if (path.endsWith('/')) path += 'index.html';
    const type = types[extname(path)];
    const allowed = /^\/(?:index\.html|style\.css|js\/[\w-]+\.js|data\/[\w-]+\.json|nine_split_quiz\/(?:index\.html|style\.css|script\.js))$/u;
    if (!type || !allowed.test(path) || !['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(404).end();
      return;
    }
    const file = join(root, path);
    if (!(await stat(file)).isFile()) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
    if (request.method === 'HEAD') response.end();
    else createReadStream(file).on('error', () => response.destroy()).pipe(response);
  } catch {
    response.writeHead(404).end();
  }
});

server.on('error', error => {
  console.error(error.code === 'EADDRINUSE'
    ? `ポート ${port} が使用中です。以前の起動ウィンドウを閉じて、もう一度実行してください。`
    : error.message);
  process.exitCode = 1;
});
server.listen(port, host, () => {
  console.log(`ブラウザで開く: ${address}\n終了するには Ctrl+C を押してください。`);
  if (!process.argv.includes('--open')) return;
  const launcher = {
    darwin: ['open', address],
    win32: ['explorer.exe', address],
  }[process.platform];
  if (launcher) {
    const child = spawn(launcher[0], launcher.slice(1), { stdio: 'ignore' });
    child.on('error', () => console.log('上記のURLをブラウザに入力してください。'));
  }
});
