import { ComponentType, lazy, LazyExoticComponent } from 'react';

/**
 * Wraps React.lazy with automatic retry on transient network/chunk fetch errors.
 * Ensures each section loads lazily on demand only when the user visits it,
 * and stays cached in browser module cache afterwards.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  retries = 2,
  delayMs = 350
): LazyExoticComponent<T> {
  return lazy(async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        return await factory();
      } catch (err) {
        lastError = err;
        if (attempt < retries) {
          await new Promise((resolve) => window.setTimeout(resolve, delayMs * (attempt + 1)));
        }
      }
    }
    throw lastError;
  });
}
