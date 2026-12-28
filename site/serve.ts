#!/usr/bin/env node
/**
 * Tiny static preview server for the generated site. Development only.
 *
 *   npx tsx site/serve.ts [--port 4173] [--dir site/dist]
 *
 * When the build was made for a subpath (its index.html has a
 * <meta name="skillproof-base"> value, for example "/skillproof"), the server
 * serves the site under that prefix and redirects "/" to it, like GitHub Pages.
 * Binds to 127.0.0.1 only. Serves files with index.html resolution and a
 * custom 404 page. No directory listings, no caching.
 */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(SITE_DIR, '..');

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.gif': 'image/gif',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function parseArgs(argv: string[]): { port: number; dir: string } {
  let port = 4173;
  let dir = join(SITE_DIR, 'dist');
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--port') {
      const v = Number(argv[++i]);
      if (!Number.isInteger(v) || v < 1 || v > 65535) throw new Error('--port needs a number between 1 and 65535');
      port = v;
    } else if (arg === '--dir' || arg === '--out') {
      const v = argv[++i];
      if (!v) throw new Error(`Missing value for ${arg}`);
      dir = resolve(v);
    } else if (arg === '--help' || arg === '-h') {
      console.log('Usage: tsx site/serve.ts [--port 4173] [--dir site/dist]');
      process.exit(0);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return { port, dir };
}

function sendFile(res: ServerResponse, file: string, status: number, method: string): void {
  const ext = extname(file).toLowerCase();
  res.writeHead(status, {
    'Content-Type': MIME[ext] ?? 'application/octet-stream',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  if (method === 'HEAD') {
    res.end();
    return;
  }
  createReadStream(file).pipe(res);
}

function sendText(res: ServerResponse, status: number, text: string): void {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(text);
}

/** Reads the base path baked into a site build ("" for a domain-root build). */
function readBasePath(root: string): string {
  try {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    const match = /<meta name="skillproof-base" content="([^"]*)">/.exec(html);
    const base = match ? match[1].replace(/\/+$/, '') : '';
    return base.startsWith('/') ? base : '';
  } catch {
    return '';
  }
}

function handle(root: string, req: IncomingMessage, res: ServerResponse, base: string): void {
  const method = req.method ?? 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    sendText(res, 405, 'Method not allowed');
    return;
  }
  let pathname: string;
  let search = '';
  try {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    pathname = decodeURIComponent(url.pathname);
    search = url.search;
  } catch {
    sendText(res, 400, 'Bad request');
    return;
  }
  if (pathname.includes('\0')) {
    sendText(res, 400, 'Bad request');
    return;
  }
  const notFound = () => {
    const page = join(root, '404.html');
    if (existsSync(page)) sendFile(res, page, 404, method);
    else sendText(res, 404, 'Not found');
  };

  // A subpath build serves its pages under the base path only.
  if (base) {
    if (pathname === '/' || pathname === base) {
      res.writeHead(302, { Location: `${base}/${search}` });
      res.end();
      return;
    }
    if (pathname === `${base}/`) {
      pathname = '/';
    } else if (pathname.startsWith(`${base}/`)) {
      pathname = pathname.slice(base.length);
    } else {
      notFound();
      return;
    }
  }

  // Resolve inside root only.
  const target = resolve(root, `.${pathname}`);
  if (target !== root && !target.startsWith(root + sep)) {
    sendText(res, 403, 'Forbidden');
    return;
  }

  if (!existsSync(target)) {
    notFound();
    return;
  }
  const stats = statSync(target);
  if (stats.isDirectory()) {
    const index = join(target, 'index.html');
    if (existsSync(index)) sendFile(res, index, 200, method);
    else notFound();
    return;
  }
  if (stats.isFile()) {
    sendFile(res, target, 200, method);
    return;
  }
  notFound();
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const { port, dir } = parseArgs(process.argv.slice(2));
    const root = resolve(dir);
    if (!existsSync(join(root, 'index.html'))) {
      console.error(`[serve] No index.html in ${root}. Run "npm run site:build" first (or pass --dir).`);
      process.exit(1);
    }
    const base = readBasePath(root);
    const server = createServer((req, res) => handle(root, req, res, base));
    server.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') console.error(`[serve] Port ${port} is in use. Try --port ${port + 1}.`);
      else console.error(`[serve] ${error.message}`);
      process.exit(1);
    });
    server.listen(port, '127.0.0.1', () => {
      console.log(`Skillproof preview: http://127.0.0.1:${port}${base}/`);
      console.log(`Serving ${root}${base ? ` under base path ${base}/` : ''}`);
    });
  } catch (error) {
    console.error(`[serve] ${(error as Error).message}`);
    process.exit(1);
  }
}
