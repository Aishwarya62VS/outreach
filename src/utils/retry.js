import { log } from './logger.js';

const DEFAULT_RETRY_OPTIONS = {
  retries: 3,
  baseDelayMs: 500,
  maxDelayMs: 10000,
  factor: 2
};

const retryableStatusCodes = new Set([429]);

function isRetryableError(error) {
  if (!error) return false;

  if (error.response) {
    const status = error.response.status;
    return retryableStatusCodes.has(status) || (status >= 500 && status < 600);
  }

  if (error.code) {
    return ['ECONNABORTED', 'ECONNRESET', 'ETIMEDOUT', 'ENETUNREACH', 'EAI_AGAIN'].includes(error.code);
  }

  const message = ((error?.message) || String(error) || '').toLowerCase();
  return message.includes('network') || message.includes('timeout') || message.includes('socket');
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Retry an async function with exponential backoff.
 * @param {Function} fn - Async function to execute.
 * @param {Object} options - Retry options.
 * @param {number} options.retries - Number of retry attempts.
 * @param {number} options.baseDelayMs - Base delay in milliseconds.
 * @param {number} options.maxDelayMs - Maximum delay in milliseconds.
 * @param {number} options.factor - Backoff factor.
 * @returns {Promise<*>}
 */
export async function retryAsync(fn, { retries, baseDelayMs, maxDelayMs, factor } = {}) {
  const opts = {
    retries: retries ?? DEFAULT_RETRY_OPTIONS.retries,
    baseDelayMs: baseDelayMs ?? DEFAULT_RETRY_OPTIONS.baseDelayMs,
    maxDelayMs: maxDelayMs ?? DEFAULT_RETRY_OPTIONS.maxDelayMs,
    factor: factor ?? DEFAULT_RETRY_OPTIONS.factor
  };
  let attempt = 0;
  let lastError = null;

  while (attempt <= opts.retries) {
    try {
      return await fn();
    } catch (error) {
      // Always preserve the original error object
      lastError = error;

      // Extract error details for logging
      const status = error?.response?.status;
      const statusText = error?.response?.statusText || '';
      const errorCode = error?.code;
      const errorMessage = error?.message || String(error) || 'Unknown error';

      const retryable = isRetryableError(error);
      const reason = status === 429 ? 'rate limit' : 'transient error';

      if (!retryable) {
        // Non-retryable error - throw immediately with full context
        const fullMsg = status ? `HTTP ${status} ${statusText}` : errorMessage;
        log.error(`Non-retryable error: ${fullMsg}${errorCode ? ` (${errorCode})` : ''}`);
        throw error;
      }

      attempt += 1;
      if (attempt > opts.retries) {
        log.error(`Max retries reached after ${opts.retries} attempts. Final error: ${errorMessage}`);
        break;
      }

      const delay = Math.min(opts.baseDelayMs * opts.factor ** (attempt - 1), opts.maxDelayMs);
      const logMsg = status ? `HTTP ${status}` : errorCode || errorMessage;
      log.warn(`Retry ${attempt}/${opts.retries} due to ${reason} (${logMsg}). Waiting ${delay}ms.`);
      await wait(delay);
    }
  }

  // If we get here, all retries failed - throw the last error we saw
  if (!lastError) {
    throw new Error('Retries exhausted but no error was captured');
  }
  throw lastError;
}
