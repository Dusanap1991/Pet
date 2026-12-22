// Sirve dist/ (la página está en /renderer/) para ver al perro en un navegador común (sin Electron).
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';

const root = resolve('dist');
const port = Number(process.env.PORT) || 5173;
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.map': 'application/json',
  '.json': 'application/json',
  '.webm': 'video/webm',
};

createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/') {
    res.writeHead(302, { Location: '/renderer/' }).end();
    return;
  }
  const file = normalize(join(root, urlPath.endsWith('/') ? `${urlPath}index.html` : urlPath));
  if ((file !== root && !file.startsWith(root + sep)) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404).end('No encontrado');
    return;
  }
  const type = types[extname(file)] || 'application/octet-stream';
  const size = statSync(file).size;
  // Pedidos por partes: sin esto el navegador no puede saltar a la mitad de un video.
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
  if (range && Number(range[1]) < size) {
    const start = Number(range[1]);
    const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    res.writeHead(206, { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes' });
    createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': size, 'Accept-Ranges': 'bytes' });
  createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => {
  console.log(`Vista previa en http://localhost:${port}`);
});
