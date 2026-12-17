import type { IncomingMessage, ServerResponse } from 'node:http';

export interface VercelRequestLike extends IncomingMessage {
  body?: unknown;
  query?: Record<string, string | string[]>;
}

export interface VercelResponseLike extends ServerResponse {
  status?: (statusCode: number) => VercelResponseLike;
  json?: (body: unknown) => void;
  send?: (body: unknown) => void;
}

export function getHeaderValue(
  req: VercelRequestLike,
  headerName: string,
): string {
  const lower = headerName.toLowerCase();
  const raw = req.headers?.[lower];
  if (typeof raw === 'string') return raw;
  if (Array.isArray(raw)) return raw[0] || '';
  return '';
}

export async function readJsonBody(req: VercelRequestLike): Promise<unknown> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      try {
        return req.body.trim() ? JSON.parse(req.body) : {};
      } catch (err) {
        console.warn('[readJsonBody] Failed to parse string req.body:', err instanceof Error ? err.message : err);
        return {};
      }
    }
    if (Buffer.isBuffer(req.body)) {
      try {
        const text = req.body.toString('utf8').trim();
        return text ? JSON.parse(text) : {};
      } catch (err) {
        console.warn('[readJsonBody] Failed to parse Buffer req.body:', err instanceof Error ? err.message : err);
        return {};
      }
    }
    if (typeof req.body === 'object') {
      return req.body;
    }
  }

  if (req.readableEnded) {
    return {};
  }

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    const maxBytes = 1_048_576; // 1MB cap
    let settled = false;

    const finish = (val: unknown) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    req.on('data', (chunk: Buffer | string) => {
      const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
      totalBytes += buf.length;
      if (totalBytes <= maxBytes) {
        chunks.push(buf);
      }
    });

    req.on('end', () => {
      if (chunks.length === 0) {
        finish({});
        return;
      }
      try {
        const text = Buffer.concat(chunks).toString('utf8').trim();
        finish(text ? JSON.parse(text) : {});
      } catch (err) {
        console.warn('[readJsonBody] Failed to parse stream body:', err instanceof Error ? err.message : err);
        finish({});
      }
    });

    req.on('close', () => finish({}));
    req.on('error', (err) => {
      console.warn('[readJsonBody] Stream read error:', err instanceof Error ? err.message : err);
      finish({});
    });
  });
}

export function sendJson(
  res: VercelResponseLike,
  statusCode: number,
  payload: Record<string, unknown>,
): void {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const target = res.status(statusCode);
    if (typeof target?.json === 'function') {
      target.json(payload);
      return;
    }
  }

  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}
