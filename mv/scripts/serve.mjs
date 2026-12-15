/**
 * 轻量零依赖静态 HTTP 服务器（支持 /__fonts__/ 与 /__data__/ 本地安全映射）
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const MV_ROOT = path.resolve(__dirname, '..');
export const WORKSPACE_ROOT = path.resolve(MV_ROOT, '..');
export const FONTS_DIR = process.env.MV_FONTS_DIR
  || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Microsoft', 'Windows', 'Fonts');
export const DATA_DIR = path.join(WORKSPACE_ROOT, 'data');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff2': 'font/woff2',
  '.md': 'text/plain; charset=utf-8',
};

function safeResolve(baseDir, relPath) {
  const clean = decodeURIComponent(relPath.split('?')[0]).replace(/^\/+/, '');
  const full = path.resolve(baseDir, clean);
  if (!full.startsWith(path.resolve(baseDir))) return null;
  return full;
}

export function createMVServer({ onFramePost = null } = {}) {
  return http.createServer((req, res) => {
    const rawUrl = req.url || '/';
    const pathname = rawUrl.split('?')[0];

    if (req.method === 'POST' && pathname === '/__frame__' && onFramePost) {
      onFramePost(req, res);
      return;
    }

    if (pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }

    let filePath = null;
    if (pathname.startsWith('/__fonts__/')) {
      filePath = safeResolve(FONTS_DIR, pathname.slice('/__fonts__/'.length));
    } else if (pathname.startsWith('/__data__/')) {
      filePath = safeResolve(DATA_DIR, pathname.slice('/__data__/'.length));
    } else {
      const rel = pathname === '/' ? 'index.html' : pathname.slice(1);
      filePath = safeResolve(MV_ROOT, rel);
    }

    if (!filePath || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'Access-Control-Allow-Origin': '*',
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

// 直接执行 `node scripts/serve.mjs` 时启动预览服务器
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4173);
  const srv = createMVServer();
  srv.listen(port, '127.0.0.1', () => {
    console.log(`[mv-serve] 运行中: http://127.0.0.1:${port}/?w=1920&h=1080&loop=1`);
  });
}
