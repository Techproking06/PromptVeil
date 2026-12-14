/*
 * Ground-truth server for the PromptVeil spike.
 *
 * It is the "OpenAI backend" for the local harness: whatever reaches it has
 * genuinely left the browser. Every request body is inspected with literal
 * substring checks against the synthetic markers, so the log is independent
 * evidence of whether interception actually worked.
 *
 * No dependencies. Run standalone with: node harness/server.mjs
 */
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { detectMarkers } from '../tests/markers.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);

/** @type {Array<Record<string, unknown>>} */
let log = [];
let seq = 0;

function record(entry) {
  const full = { seq: ++seq, ts: Date.now(), ...entry };
  log.push(full);
  if (log.length > 500) log = log.slice(-500);
  return full;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(body);
}

async function handler(req, res) {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const path = url.pathname;

  if (req.method === 'GET' && (path === '/' || path.startsWith('/c/'))) {
    const html = await readFile(join(here, 'index.html'));
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    return res.end(html);
  }

  if (req.method === 'GET' && path === '/_log') return sendJson(res, 200, log);

  if (req.method === 'GET' && path === '/_fixture') {
    const name = url.searchParams.get('name') || '';
    if (!/^[A-Za-z0-9._-]+$/.test(name)) {
      res.writeHead(400);
      return res.end('bad fixture name');
    }
    try {
      const data = await readFile(join(here, '..', 'test-data', name));
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'no-store' });
      return res.end(data);
    } catch (_) {
      res.writeHead(404);
      return res.end('fixture not found');
    }
  }

  if (req.method === 'POST' && path === '/_reset') {
    log = [];
    seq = 0;
    return sendJson(res, 200, { ok: true });
  }

  if (req.method === 'GET' && path === '/favicon.ico') {
    res.writeHead(204);
    return res.end();
  }

  if (req.method === 'POST') {
    const buffer = await readBody(req);
    const text = buffer.toString('utf8');
    const markers = detectMarkers(text);
    const clean = text.includes('CLEAN-MARKER-OK');

    if (path === '/api/files') {
      const name = url.searchParams.get('name') || 'unnamed';
      const textLike = /^(text\/|application\/json)/.test(req.headers['content-type'] || '');
      return sendJson(
        res,
        200,
        record({
          type: 'file',
          path,
          name,
          size: buffer.length,
          sha256: createHash('sha256').update(buffer).digest('hex').slice(0, 16),
          markers,
          clean,
          // Stored only so the test suite can verify that a sanitized upload
          // still carries usable structure. Synthetic data only.
          lines: textLike ? text.split('\n').length : null,
          hasRedactionMarker: textLike ? /\[REDACTED:[a-z-]+\]/.test(text) : null,
          bodyText: textLike && buffer.length < 1024 * 1024 ? text : null
        })
      );
    }

    if (path === '/api/conversation') {
      let parsed = null;
      try {
        parsed = JSON.parse(text);
      } catch (_) {
        /* keep raw evidence */
      }
      return sendJson(
        res,
        200,
        record({
          type: 'conversation',
          path,
          size: buffer.length,
          markers,
          clean,
          hasPrompt: !!(parsed && parsed.prompt),
          attachmentCount: parsed && Array.isArray(parsed.attachments) ? parsed.attachments.length : null
        })
      );
    }

    if (path === '/api/beacon' || path === '/api/form-fallback') {
      const entry = record({ type: path.replace('/api/', ''), path, size: buffer.length, markers, clean });
      if (path === '/api/form-fallback') {
        // Native form POST navigates the page; answer with a minimal document.
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end('<!doctype html><title>form received</title><p id="form-result">form received</p>');
      }
      res.writeHead(204);
      return res.end();
    }
  }

  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('not found');
}

export function startServer(port = PORT) {
  const server = http.createServer(handler);
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve({ server, port }));
  });
}

export function getLog() {
  return log;
}

export function resetLog() {
  log = [];
  seq = 0;
}

if (process.argv[1] && process.argv[1].endsWith('server.mjs')) {
  const { port } = await startServer();
  console.log(`[harness] http://127.0.0.1:${port}`);
}
