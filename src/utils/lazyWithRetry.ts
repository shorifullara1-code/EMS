import { ComponentType, lazy, LazyExoticComponent } from 'react';

const CHUNK_RELOAD_KEY = 'campusledger_chunk_reload_at';

function isChunkLoadError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /loading chunk|dynamically imported module|importing a module script failed|failed to fetch|unable to preload css/i.test(
    msg
  );
}

/**
 * Wraps React.lazy with automatic retry on transient network/chunk fetch errors,
 * plus a guarded one-time reload when a deployment updates hashed chunk filenames.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  retries = 2,
  delayMs = 300
): LazyExoticComponent<T> {
  return lazy(async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        return await factory();
      } catch (err) {
        lastError = err;
        if (attempt < retries) {
          await new Promise((resolve) =>
            window.setTimeout(resolve, delayMs * (attempt + 1))
          );
        }
      }
    }

    if (typeof window !== 'undefined' && isChunkLoadError(lastError)) {
      try {
        const lastReload = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
        const now = Date.now();
        if (!Number.isFinite(lastReload) || now - lastReload > 10000) {
          window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
          window.location.reload();
          return await new Promise<never>(() => {});
        }
      } catch {
        // Ignore sessionStorage restrictions
      }
    }

    throw lastError;
  });
}
