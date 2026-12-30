import { useSyncExternalStore } from 'react';

export type CapturedErrorSource =
  | 'runtime'
  | 'react'
  | 'api'
  | 'admin'
  | 'supabase';

export interface CapturedAppError {
  id: string;
  source: CapturedErrorSource;
  action: string;
  message: string;
  endpoint?: string;
  route?: string;
  component?: string;
  details?: string;
  timestamp: string;
  dismissed: boolean;
  onRetry?: () => void | Promise<void>;
}

export interface CaptureAppErrorInput {
  source?: CapturedErrorSource;
  action: string;
  error?: unknown;
  message?: string;
  endpoint?: string;
  component?: string;
  details?: string;
  onRetry?: () => void | Promise<void>;
}

const MAX_CAPTURED_ERRORS = 25;
let errorHistory: CapturedAppError[] = [];
const listeners = new Set<() => void>();
let globalCaptureInstalled = false;

function notifyListeners() {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function sanitizeSensitiveText(raw: unknown, maxLen = 1800): string {
  if (raw === null || raw === undefined) return '';
  let text =
    typeof raw === 'string'
      ? raw
      : raw instanceof Error
        ? raw.stack || raw.message
        : (() => {
            try {
              return JSON.stringify(raw, null, 2);
            } catch {
              return String(raw);
            }
          })();

  // Redact Bearer tokens, Supabase keys, JWTs, Telegram bot tokens, and PIN/password fields
  text = text
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(
      /(apikey|api_key|token|secret|service_role|serviceRoleKey|telegramBotToken|adminPin|password|password_hash|pin)\s*([=:])\s*(['"]?)[^'",\s}&]+(\3)/gi,
      '$1$2$3[REDACTED]$4',
    )
    .replace(/\bsb_(?:secret|publishable)_[A-Za-z0-9_-]+/g, '[REDACTED_KEY]')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{6,}\b/g, '[REDACTED_JWT]')
    .replace(/\b\d{8,12}:[A-Za-z0-9_-]{25,}\b/g, '[REDACTED_BOT_TOKEN]');

  if (text.length > maxLen) {
    return `${text.slice(0, maxLen - 16)}\n... (truncated)`;
  }
  return text.trim();
}

function extractErrorMessage(error: unknown, fallbackMessage?: string): string {
  if (typeof fallbackMessage === 'string' && fallbackMessage.trim()) {
    return sanitizeSensitiveText(fallbackMessage, 500);
  }
  if (error instanceof Error && error.message) {
    return sanitizeSensitiveText(error.message, 500);
  }
  if (error && typeof error === 'object') {
    const obj = error as Record<string, unknown>;
    const parts = [obj.message, obj.error, obj.details, obj.hint]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .map((v) => v.trim());
    if (parts.length > 0) {
      return sanitizeSensitiveText(parts.join(' · '), 500);
    }
  }
  if (typeof error === 'string' && error.trim()) {
    return sanitizeSensitiveText(error, 500);
  }
  return 'Unexpected error occurred.';
}

function extractErrorDetails(error: unknown, explicitDetails?: string): string | undefined {
  const chunks: string[] = [];
  if (explicitDetails?.trim()) {
    chunks.push(sanitizeSensitiveText(explicitDetails, 900));
  }
  if (error instanceof Error && error.stack) {
    const cleanStack = sanitizeSensitiveText(error.stack, 1000);
    if (cleanStack && !chunks.includes(cleanStack)) {
      chunks.push(cleanStack);
    }
  } else if (error && typeof error === 'object') {
    const obj = error as Record<string, unknown>;
    const meta = ['code', 'status', 'hint', 'details']
      .filter((k) => obj[k] !== undefined && obj[k] !== null && String(obj[k]).trim() !== '')
      .map((k) => `${k}: ${String(obj[k])}`);
    if (meta.length > 0) {
      chunks.push(sanitizeSensitiveText(meta.join(' | '), 500));
    }
  }
  const combined = chunks.filter(Boolean).join('\n');
  return combined || undefined;
}

export function isIgnorableNoiseError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    !lower ||
    lower.includes('send was called before connect') ||
    lower.includes('sendbeforeconnecterror') ||
    lower.includes('resizeobserver loop') ||
    lower.includes('the user aborted a request') ||
    lower.includes('aborterror') ||
    lower.includes('script error.')
  );
}

export function captureAppError(input: CaptureAppErrorInput): CapturedAppError | null {
  const message = extractErrorMessage(input.error, input.message);
  if (isIgnorableNoiseError(message)) {
    return null;
  }

  const route =
    typeof window !== 'undefined'
      ? `${window.location.pathname}${window.location.search}${window.location.hash}`
      : '/';
  const details = extractErrorDetails(input.error, input.details);
  const nowMs = Date.now();

  // Deduplicate rapid identical errors (or matching endpoint+message) within 5 seconds
  const duplicate = errorHistory.find(
    (item) =>
      !item.dismissed &&
      nowMs - new Date(item.timestamp).getTime() < 5000 &&
      ((item.action === input.action &&
        item.message === message &&
        item.endpoint === input.endpoint) ||
        (Boolean(input.endpoint) &&
          item.endpoint === input.endpoint &&
          item.message === message)),
  );
  if (duplicate) {
    return duplicate;
  }

  const entry: CapturedAppError = {
    id: `err-${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
    source: input.source || 'runtime',
    action: sanitizeSensitiveText(input.action || 'Application Action', 120),
    message,
    endpoint: input.endpoint ? sanitizeSensitiveText(input.endpoint, 200) : undefined,
    route: sanitizeSensitiveText(route, 200),
    component: input.component ? sanitizeSensitiveText(input.component, 100) : undefined,
    details,
    timestamp: new Date(nowMs).toISOString(),
    dismissed: false,
    onRetry: input.onRetry,
  };

  errorHistory = [entry, ...errorHistory].slice(0, MAX_CAPTURED_ERRORS);
  notifyListeners();
  return entry;
}

export function dismissCapturedError(id: string): void {
  errorHistory = errorHistory.map((item) =>
    item.id === id ? { ...item, dismissed: true } : item,
  );
  notifyListeners();
}

export function dismissAllVisibleErrors(): void {
  errorHistory = errorHistory.map((item) => ({ ...item, dismissed: true }));
  notifyListeners();
}

export function clearCapturedErrors(): void {
  errorHistory = [];
  notifyListeners();
}

export function getCapturedErrors(): CapturedAppError[] {
  return errorHistory;
}

export function subscribeCapturedErrors(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useCapturedErrors(): CapturedAppError[] {
  return useSyncExternalStore(
    subscribeCapturedErrors,
    getCapturedErrors,
    () => [],
  );
}

export function formatErrorForAiFix(err: CapturedAppError): string {
  const lines = [
    '[Error Report for AI Fix]',
    `Time: ${err.timestamp}`,
    `Source: ${err.source}`,
    `Action: ${err.action}`,
  ];
  if (err.component) lines.push(`Component: ${err.component}`);
  if (err.route) lines.push(`Page / Route: ${err.route}`);
  if (err.endpoint) lines.push(`Endpoint: ${err.endpoint}`);
  lines.push(`Error Message: ${err.message}`);
  if (err.details) {
    lines.push('Technical Details:');
    lines.push(err.details);
  }
  lines.push('Request: Please inspect the root cause and fix this issue.');
  return sanitizeSensitiveText(lines.join('\n'), 3500);
}

export function formatAllErrorsForAiFix(errors: CapturedAppError[]): string {
  return errors
    .slice(0, 8)
    .map((err, idx) => `--- Issue #${idx + 1} ---\n${formatErrorForAiFix(err)}`)
    .join('\n\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

const suppressedFetchInits = new WeakSet<RequestInit>();

export function isTransientFetchFailure(errOrMsg: unknown): boolean {
  const raw =
    typeof errOrMsg === 'string'
      ? errOrMsg
      : errOrMsg instanceof Error
        ? `${errOrMsg.name} ${errOrMsg.message}`
        : errOrMsg && typeof errOrMsg === 'object'
          ? String(
              (errOrMsg as Record<string, unknown>).message ??
                (errOrMsg as Record<string, unknown>).error ??
                '',
            )
          : String(errOrMsg ?? '');
  const lower = raw.toLowerCase();
  return (
    lower.includes('fetch failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('econnrefused') ||
    lower.includes('enotfound') ||
    lower.includes('ehostunreach') ||
    lower.includes('epipe') ||
    lower.includes('und_err_') ||
    lower.includes('socket hang up') ||
    lower.includes('connection reset') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('aborted') ||
    lower.includes('telegram request failed') ||
    lower.includes('bad gateway') ||
    lower.includes('service unavailable') ||
    lower.includes('gateway timeout') ||
    lower.includes('network connection was lost') ||
    lower.includes('internet connection appears to be offline')
  );
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function isRetryableHttpStatus(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

export async function fetchWithAutoRetry(
  input: RequestInfo | URL,
  init?: RequestInit,
  options?: {
    maxRetries?: number;
    retryDelayMs?: number;
  },
): Promise<Response> {
  const maxRetries = Math.max(0, options?.maxRetries ?? 2);
  const retryDelayMs = Math.max(100, options?.retryDelayMs ?? 1500);
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const hasRetriesRemaining = attempt < maxRetries;
    const attemptInit: RequestInit = init ? { ...init } : {};
    if (hasRetriesRemaining) {
      suppressedFetchInits.add(attemptInit);
    }

    try {
      const response = await fetch(input, attemptInit);
      if (hasRetriesRemaining) {
        if (isRetryableHttpStatus(response.status)) {
          await sleepMs(retryDelayMs);
          continue;
        }
        if (response.status >= 500) {
          const errBodyText = await response
            .clone()
            .text()
            .catch(() => '');
          if (isTransientFetchFailure(errBodyText)) {
            await sleepMs(retryDelayMs);
            continue;
          }
        }
      }
      return response;
    } catch (err) {
      lastError = err;
      const aborted =
        (init?.signal && init.signal.aborted) ||
        (err instanceof Error && err.name === 'AbortError');
      if (!aborted && hasRetriesRemaining && isTransientFetchFailure(err)) {
        await sleepMs(retryDelayMs);
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('fetch failed');
}

export async function retryOnTransientError<T>(
  fn: () => Promise<T>,
  options?: {
    maxRetries?: number;
    retryDelayMs?: number;
    shouldRetryResult?: (result: T) => boolean;
  },
): Promise<T> {
  const maxRetries = Math.max(0, options?.maxRetries ?? 2);
  const retryDelayMs = Math.max(100, options?.retryDelayMs ?? 1500);

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const hasRetriesRemaining = attempt < maxRetries;
    try {
      const result = await fn();
      if (hasRetriesRemaining && options?.shouldRetryResult?.(result)) {
        await sleepMs(retryDelayMs);
        continue;
      }
      return result;
    } catch (err) {
      if (hasRetriesRemaining && isTransientFetchFailure(err)) {
        await sleepMs(retryDelayMs);
        continue;
      }
      throw err;
    }
  }

  return fn();
}

function shouldSkipHttpErrorCapture(endpoint: string, status: number): boolean {
  // Do not treat normal auth/validation 4xx responses as unexpected app crashes
  if (endpoint.includes('/api/admin/verify-pin') && (status === 401 || status === 403)) {
    return true;
  }
  if (status === 403 && endpoint.includes('/api/telegram/notify')) {
    return true;
  }
  if (status === 401 && endpoint.includes('/api/admin/')) {
    return true;
  }
  if (
    status >= 400 &&
    status < 500 &&
    (endpoint.includes('/api/customer/history') ||
      endpoint.includes('/api/customer/referral') ||
      endpoint.includes('/api/customer/password-action') ||
      endpoint.includes('/api/player-lookup'))
  ) {
    return true;
  }
  return false;
}

function extractUrlPath(input: RequestInfo | URL): string {
  try {
    if (typeof input === 'string') return input.split('?')[0];
    if (input instanceof URL) return input.pathname;
    if (typeof Request !== 'undefined' && input instanceof Request) {
      return input.url.split('?')[0];
    }
  } catch {
    // Ignore URL parse error
  }
  return '';
}

export function installGlobalErrorCapture(): void {
  if (typeof window === 'undefined' || globalCaptureInstalled) return;
  globalCaptureInstalled = true;

  window.addEventListener('error', (event: ErrorEvent) => {
    const msg = event.message || event.error?.message || '';
    if (isIgnorableNoiseError(msg)) return;
    const loc = event.filename
      ? `${event.filename.split('/').pop()}:${event.lineno}:${event.colno}`
      : undefined;
    captureAppError({
      source: 'runtime',
      action: 'Unhandled Runtime Error',
      error: event.error || msg,
      message: msg || 'Unhandled runtime error',
      details: loc ? `Location: ${loc}` : undefined,
    });
  });

  window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    const reason = event.reason;
    const msg =
      reason instanceof Error
        ? reason.message
        : typeof reason === 'string'
          ? reason
          : 'Unhandled promise rejection';
    if (isIgnorableNoiseError(msg)) return;
    captureAppError({
      source: 'runtime',
      action: 'Unhandled Async Error',
      error: reason,
      message: msg,
    });
  });

  if (typeof window.fetch !== 'function') return;
  const originalFetch = window.fetch.bind(window);
  const wrappedFetch: typeof window.fetch = async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ) => {
    const rawUrl = extractUrlPath(input);
    const isAppApi = rawUrl.startsWith('/api/') || rawUrl.includes('/api/');
    const isSupabaseRest = rawUrl.includes('.supabase.co/');
    const suppressCapture = Boolean(init && suppressedFetchInits.has(init));

    try {
      const response = await originalFetch(input, init);

      if (
        !suppressCapture &&
        !response.ok &&
        (isAppApi || (isSupabaseRest && response.status >= 500))
      ) {
        const cleanEndpoint = rawUrl.replace(/^https?:\/\/[^/]+/, '');
        if (!shouldSkipHttpErrorCapture(cleanEndpoint, response.status)) {
          let errMsg = `HTTP ${response.status} ${response.statusText || ''}`.trim();
          let detailBody = '';
          try {
            const cloned = response.clone();
            const text = await cloned.text();
            if (text) {
              try {
                const parsed = JSON.parse(text) as {
                  error?: string;
                  message?: string;
                  details?: string;
                  hint?: string;
                };
                errMsg = parsed.error || parsed.message || errMsg;
                detailBody = [parsed.details, parsed.hint].filter(Boolean).join(' · ');
              } catch {
                detailBody = text.slice(0, 350);
              }
            }
          } catch {
            // Ignore body read failure
          }

          captureAppError({
            source: cleanEndpoint.startsWith('/api/admin')
              ? 'admin'
              : isSupabaseRest
                ? 'supabase'
                : 'api',
            action: cleanEndpoint.startsWith('/api/telegram')
              ? 'Telegram Notification API'
              : cleanEndpoint.startsWith('/api/admin')
                ? 'Admin Server API'
                : isSupabaseRest
                  ? 'Supabase Server Error'
                  : 'API Request Failed',
            message: errMsg,
            endpoint: cleanEndpoint,
            details: `HTTP Status: ${response.status}${detailBody ? `\n${detailBody}` : ''}`,
          });
        }
      }

      return response;
    } catch (err) {
      if (!suppressCapture && isAppApi) {
        const cleanEndpoint = rawUrl.replace(/^https?:\/\/[^/]+/, '');
        captureAppError({
          source: cleanEndpoint.startsWith('/api/admin') ? 'admin' : 'api',
          action: 'API Network Error',
          error: err,
          endpoint: cleanEndpoint,
        });
      }
      throw err;
    }
  };

  try {
    const ownDesc = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (ownDesc && !ownDesc.configurable) {
      if (ownDesc.writable) {
        window.fetch = wrappedFetch;
      }
      return;
    }
    Object.defineProperty(window, 'fetch', {
      value: wrappedFetch,
      configurable: true,
      writable: true,
    });
  } catch {
    // Environment locks window.fetch (e.g. sandbox proxy); explicit captureAppError hooks still handle API/admin errors.
  }
}
