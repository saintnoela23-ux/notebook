// 이 PC에서 화면을 미리 보기 위한 작은 서버 (GitHub에 올린 뒤에는 필요 없음)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };
createServer(async (req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const rel = p === '/' ? 'index.html' : p.slice(1);
  const file = path.join(root, rel);
  // 화면과 수집 자료만 내보냄 (.env 같은 파일은 내보내지 않음)
  if (!file.startsWith(root) || !(rel === 'index.html' || rel.startsWith('data/'))) { res.writeHead(404); return res.end('없음'); }
  try {
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'text/plain; charset=utf-8' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('없음'); }
}).listen(4173, '127.0.0.1', () => console.log('http://127.0.0.1:4173'));
