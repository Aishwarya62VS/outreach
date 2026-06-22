import { normalizeDomain } from './validators.js';

function dedupeBy(items = [], keyFn) {
  const seen = new Set();
  const result = [];

  for (const item of items) {
    const key = keyFn(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }

  return result;
}

/**
 * Deduplicate an array of primitive values.
 * @param {Array<string|number>} values
 * @returns {Array<string|number>}
 */
export function dedupePrimitives(values = []) {
  return Array.from(new Set(values.filter((value) => value !== undefined && value !== null)));
}

/**
 * Deduplicate companies by normalized domain.
 * @param {Array<{domain:string}>} companies
 * @returns {Array<{domain:string}>}
 */
export function dedupeCompaniesByDomain(companies = []) {
  return dedupeBy(companies, (company) => normalizeDomain(company.domain));
}

/**
 * Deduplicate contact records by linkedin URL or email.
 * @param {Array<{linkedin:string,email:string}>} contacts
 * @returns {Array<{linkedin:string,email:string}>}
 */
export function dedupeContactsByLinkedinOrEmail(contacts = []) {
  return dedupeBy(contacts, (contact) => {
    const linkedin = contact.linkedinUrl?.trim().toLowerCase();
    const email = contact.email?.trim().toLowerCase();
    return linkedin || email || null;
  });
}

/**
 * Deduplicate verified leads by email address.
 * @param {Array<{email:string}>} leads
 * @returns {Array<{email:string}>}
 */
export function dedupeVerifiedLeadsByEmail(leads = []) {
  return dedupeBy(leads, (lead) => lead.email?.trim().toLowerCase());
}

export { dedupeBy };
