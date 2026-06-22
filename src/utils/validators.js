/**
 * Normalize a domain by stripping protocol, www, port, and path.
 * @param {string} value
 * @returns {string}
 */
export function normalizeDomain(value) {
  if (!value || typeof value !== 'string') return '';

  let normalized = value.trim().toLowerCase();
  normalized = normalized.replace(/^https?:\/\//, '');
  normalized = normalized.replace(/^www\./, '');
  normalized = normalized.replace(/:\d+$/, '');
  normalized = normalized.replace(/\/.*$/, '');
  return normalized;
}

const DOMAIN_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/i;
const LINKEDIN_PATTERN = /^\/((in|pub|company)\/[^\s/]+)(\/.*)?$/i;

/**
 * Validate a company domain string.
 * @param {string} domain
 * @returns {boolean}
 */
export function isValidDomain(domain) {
  const normalized = normalizeDomain(domain);
  return DOMAIN_PATTERN.test(normalized);
}

/**
 * Validate an email address.
 * @param {string} email
 * @returns {boolean}
 */
export function isValidEmail(email) {
  return typeof email === 'string' && EMAIL_PATTERN.test(email.trim());
}

/**
 * Validate a LinkedIn profile or company URL.
 * @param {string} url
 * @returns {boolean}
 */
export function isValidLinkedinUrl(url) {
  if (typeof url !== 'string') return false;

  try {
    const parsed = new URL(url.trim());
    if (!parsed.hostname.toLowerCase().includes('linkedin.com')) return false;
    return LINKEDIN_PATTERN.test(parsed.pathname);
  } catch {
    return false;
  }
}
