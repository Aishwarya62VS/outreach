/**
 * RocketReach integration service
 *
 * Input: array of contact objects with {companyDomain:string, fullName:string, linkedinUrl?:string, companyName?:string, firstName?:string, title?:string}
 * Output: Promise<Array<{companyDomain:string, companyName?:string, fullName:string, firstName?:string, title?:string, linkedinUrl?:string, email:string, source:'rocketreach'}>>
 *
 * API reference implementation:
 * https://github.com/rocketreach/rocketreach_python
 *
 * Lookup strategy:
 *   - first preference: LinkedIn URL lookup if RocketReach supports it
 *   - fallback: name + company domain/company name lookup
 *
 * Async / rate-limit handling:
 *   - incomplete lookups are polled through person/checkStatus
 *   - rate-limit handling is supported through retryAsync on 429 errors
 */

import axios from 'axios';
import { retryAsync } from '../utils/retry.js';
import { dedupeVerifiedLeadsByEmail } from '../utils/dedupe.js';
import { isValidLinkedinUrl, isValidEmail } from '../utils/validators.js';
import { log } from '../utils/logger.js';
import env from '../config/env.js';

const POLL_INTERVAL_MS = 1000;
const MAX_POLL_ATTEMPTS = 20;

function buildRequestPayload(contact) {
  if (contact.linkedinUrl && isValidLinkedinUrl(contact.linkedinUrl)) {
    return {
      linkedin_url: contact.linkedinUrl
    };
  }

  return {
    name: contact.fullName,
    current_employer: contact.companyDomain || contact.companyName
  };
}

function buildHeaders() {
  return {
    'Api-Key': env.ROCKETREACH_API_KEY,
    Accept: 'application/json'
  };
}

function getEndpoint() {
  return `${env.ROCKETREACH_BASE_URL.replace(/\/$/, '')}/api/v2/person/lookup`;
}

function getStatusEndpoint() {
  return `${env.ROCKETREACH_BASE_URL.replace(/\/$/, '')}/api/v2/person/checkStatus`;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function unwrapPerson(responseData) {
  if (Array.isArray(responseData)) return responseData[0] || {};
  return responseData?.person || responseData?.data || responseData || {};
}

async function getWithRetry(url, headers, params) {
  return retryAsync(async () => {
    const response = await axios.get(url, {
      headers,
      params,
      timeout: 10000
    });
    return response.data;
  });
}

async function executeRequest(contact) {
  const url = getEndpoint();
  const headers = buildHeaders();
  const params = buildRequestPayload(contact);
  const lookupMethod = contact.linkedinUrl ? 'LinkedIn URL' : 'name+company';

  log.info(`Calling RocketReach endpoint ${url} for ${contact.fullName} (${lookupMethod})`);
  let person = unwrapPerson(await getWithRetry(url, headers, params));

  if (!person.id || person.status === 'complete') return person;

  const statusUrl = getStatusEndpoint();
  for (let attempt = 1; attempt <= MAX_POLL_ATTEMPTS; attempt += 1) {
    await wait(POLL_INTERVAL_MS);
    person = unwrapPerson(await getWithRetry(statusUrl, headers, { ids: person.id }));
    if (person.status === 'complete') return person;
  }

  log.warn(`RocketReach lookup timed out while processing ${contact.fullName}`);
  return person;
}

function getMockVerifiedEmail(contact, index) {
  log.warn(`MOCK_MODE enabled: returning mock email for ${contact.fullName} at ${contact.companyDomain}`);
  const normalizedCompany = contact.companyDomain.replace(/\.[^.]+$/, '');
  const domain = `${normalizedCompany}.example.com`;
  return {
    companyDomain: contact.companyDomain,
    companyName: contact.companyName,
    fullName: contact.fullName,
    firstName: contact.firstName,
    title: contact.title,
    linkedinUrl: contact.linkedinUrl,
    email: `${contact.firstName?.toLowerCase() || 'contact'}${index + 1}@${domain}`,
    source: 'rocketreach'
  };
}

function mapResponse(contact, responseData) {
  const person = unwrapPerson(responseData);
  const verifiedWorkEmail = person.emails?.find((entry) => (
    entry?.type === 'professional'
    && entry?.smtp_valid === 'valid'
    && isValidEmail(entry?.email)
  ))?.email;
  const email = person.current_work_email || verifiedWorkEmail || '';

  if (person.status && person.status !== 'complete') {
    log.warn(`RocketReach did not finish processing ${contact.fullName}`);
    return null;
  }

  if (!isValidEmail(email)) {
    log.warn(`RocketReach returned invalid or empty email for ${contact.fullName}`);
    return null;
  }

  return {
    companyDomain: contact.companyDomain,
    companyName: contact.companyName,
    fullName: contact.fullName,
    firstName: contact.firstName,
    title: contact.title,
    linkedinUrl: contact.linkedinUrl,
    email,
    source: 'rocketreach'
  };
}

/**
 * Resolve verified email addresses for a list of contacts using RocketReach.
 * @param {Array<{companyDomain:string,fullName:string,linkedinUrl?:string,companyName?:string,firstName?:string,title?:string}>} contacts
 * @returns {Promise<Array<{companyDomain:string,companyName?:string,fullName:string,firstName?:string,title?:string,linkedinUrl?:string,email:string,source:'rocketreach'}>>}
 */
export async function resolveVerifiedEmails(contacts = []) {
  if (!Array.isArray(contacts) || contacts.length === 0) {
    log.warn('No contacts provided to RocketReach service');
    return [];
  }

  log.info(`Starting email verification for ${contacts.length} contacts via RocketReach`);

  const results = [];
  let skipped = 0;
  let resolved = 0;

  for (const [index, contact] of contacts.entries()) {
    let resolvedLead;
    try {
      resolvedLead = await resolveSingleContactEmail(contact, index);
    } catch (error) {
      if (error?.code === 'ROCKETREACH_CREDITS_EXHAUSTED') {
        const remaining = contacts.length - index;
        skipped += remaining;
        log.warn(`RocketReach lookup credits exhausted; skipping ${remaining} remaining contacts`);
        break;
      }
      throw error;
    }

    if (!resolvedLead) {
      skipped += 1;
      continue;
    }

    results.push(resolvedLead);
    resolved += 1;
  }

  const deduped = dedupeVerifiedLeadsByEmail(results);
  const failed = contacts.length - resolved - skipped;
  log.info(`RocketReach stage: ${contacts.length} input, ${resolved} resolved, ${skipped} skipped, ${failed} failed or invalid`);
  log.info(`RocketReach verified ${deduped.length} unique emails`);
  return deduped;
}

async function resolveSingleContactEmail(contact, index) {
  // Validate that we have enough identifying information
  const hasLinkedin = contact.linkedinUrl && isValidLinkedinUrl(contact.linkedinUrl);
  const hasNameAndCompany = contact.fullName && contact.companyDomain;

  if (!hasLinkedin && !hasNameAndCompany) {
    log.warn(`Skipping ${contact?.fullName || 'unknown contact'}: insufficient identifying information (need LinkedIn URL or name+domain)`);
    return null;
  }

  if (env.MOCK_MODE) {
    return getMockVerifiedEmail(contact, index);
  }

  try {
    const responseData = await executeRequest(contact);
    const mapped = mapResponse(contact, responseData);
    if (mapped) {
      log.success(`Resolved email for ${contact.fullName}: ${mapped.email}`);
    }
    return mapped;
  } catch (error) {
    const errorMessage = error?.message || String(error) || 'Unknown error';
    const status = error?.response?.status;
    const responseData = error?.response?.data;
    const detail = responseData?.detail || responseData?.error;

    if (status === 403 && /insufficient lookup credits/i.test(detail || '')) {
      const creditsError = new Error(detail);
      creditsError.code = 'ROCKETREACH_CREDITS_EXHAUSTED';
      throw creditsError;
    }

    log.error(`RocketReach failed for ${contact.fullName}: ${status ? `HTTP ${status} - ` : ''}${detail || errorMessage}`);
    return null;
  }
}
