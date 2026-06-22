/**
 * Prospeo integration service
 *
 * Input: array of company objects with {domain:string, companyName?:string}
 * Output: Promise<Array<{companyDomain:string, fullName:string, firstName?:string, lastName?:string, title?:string, seniority?:string, linkedinUrl:string, companyName?:string, source:'prospeo'}>>
 *
 * API docs: https://prospeo.io/api-docs/search-person
 *
 * Pagination / rate-limit handling:
 *   - pagination should be implemented in executeRequest when the API returns page tokens or offsets
 *   - rate-limit handling is supported through retryAsync on 429 and transient errors
 */

import axios from 'axios';
import { retryAsync } from '../utils/retry.js';
import { dedupeBy } from '../utils/dedupe.js';
import { log } from '../utils/logger.js';
import env from '../config/env.js';

const DECISION_MAKER_KEYWORDS = ['cxo', 'c-suite', 'chief', 'vp', 'vice president', 'founder', 'co-founder', 'partner', 'head', 'director', 'owner'];

function splitName(fullName) {
  const trimmed = (fullName || '').trim();
  const parts = trimmed.split(/\s+/).filter(Boolean);
  return {
    fullName: trimmed,
    firstName: parts[0] || '',
    lastName: parts.slice(1).join(' ') || ''
  };
}

function buildRequestPayload(domain) {
  return {
    page: 1,
    filters: {
      company: {
        websites: {
          include: [domain]
        }
      },
      person_seniority: {
        include: ['Founder/Owner', 'C-Suite', 'Partner', 'Vice President', 'Head', 'Director']
      }
    }
  };
}

function buildHeaders() {
  return {
    'X-KEY': env.PROSPEO_API_KEY,
    'Content-Type': 'application/json'
  };
}

function getEndpoint() {
  return `${env.PROSPEO_BASE_URL.replace(/\/$/, '')}/search-person`;
}

async function executeRequest(domain) {
  const url = getEndpoint();
  const headers = buildHeaders();
  const payload = buildRequestPayload(domain);

  return retryAsync(async () => {
    log.info(`Calling Prospeo endpoint ${url} for ${domain}`);
    try {
      const response = await axios.post(url, payload, {
        headers,
        timeout: 10000
      });
      return response.data;
    } catch (error) {
      if (error?.response?.data?.error_code === 'NO_RESULTS') {
        return { error: false, results: [] };
      }
      throw error;
    }
  });
}

function isDecisionMaker(rawContact) {
  const person = rawContact?.person || rawContact || {};
  const currentJob = person?.job_history?.find((job) => job.current) || {};
  const title = (person.current_job_title || person.title || person.job_title || currentJob.title || '').toLowerCase();
  const level = (person.level || person.seniority || currentJob.seniority || '').toLowerCase();
  const name = person.full_name || person.name || `${person.first_name || ''} ${person.last_name || ''}`.trim();

  if (!person?.linkedin_url || !name) return false;

  const combined = `${title} ${level}`.toLowerCase();
  return DECISION_MAKER_KEYWORDS.some((keyword) => combined.includes(keyword));
}

function getMockDecisionMakers(company) {
  log.warn(`MOCK_MODE enabled: returning mock decision makers for ${company.domain}`);
  return [
    {
      companyDomain: company.domain,
      companyName: company.companyName,
      fullName: 'Jordan Blake',
      firstName: 'Jordan',
      lastName: 'Blake',
      title: 'VP of Revenue Operations',
      seniority: 'VP',
      linkedinUrl: `https://www.linkedin.com/in/jordan-blake-${company.domain.replace(/\./g, '-')}`,
      source: 'prospeo'
    },
    {
      companyDomain: company.domain,
      companyName: company.companyName,
      fullName: 'Avery Chen',
      firstName: 'Avery',
      lastName: 'Chen',
      title: 'Director of Sales',
      seniority: 'Director',
      linkedinUrl: `https://www.linkedin.com/in/avery-chen-${company.domain.replace(/\./g, '-')}`,
      source: 'prospeo'
    },
    {
      companyDomain: company.domain,
      companyName: company.companyName,
      fullName: 'Taylor Morgan',
      firstName: 'Taylor',
      lastName: 'Morgan',
      title: 'Head of Customer Success',
      seniority: 'Head',
      linkedinUrl: `https://www.linkedin.com/in/taylor-morgan-${company.domain.replace(/\./g, '-')}`,
      source: 'prospeo'
    }
  ].slice(0, env.MAX_CONTACTS_PER_COMPANY);
}

function mapResponse(responseData, company) {
  const rawContacts = responseData?.contacts || responseData?.results || [];
  const filtered = Array.isArray(rawContacts)
    ? rawContacts.filter((contact) => isDecisionMaker(contact)).slice(0, env.MAX_CONTACTS_PER_COMPANY)
    : [];

  return filtered
    .map((raw) => {
      const person = raw?.person || raw || {};
      const currentJob = person?.job_history?.find((job) => job.current) || {};
      const name = (person.full_name || person.name || `${person.first_name || ''} ${person.last_name || ''}`).trim();
      const { firstName, lastName, fullName } = splitName(name);

      return {
        companyDomain: company.domain,
        companyName: company.companyName,
        fullName,
        firstName,
        lastName,
        title: person.current_job_title || person.title || person.job_title || currentJob.title || '',
        seniority: person.level || person.seniority || currentJob.seniority || '',
        linkedinUrl: person.linkedin_url,
        source: 'prospeo'
      };
    });
}

function dedupeContacts(contacts = []) {
  return dedupeBy(contacts, (contact) => {
    const key = contact.linkedinUrl?.trim().toLowerCase();
    if (key) return key;
    return `${contact.fullName?.trim().toLowerCase()}|${contact.companyDomain?.trim().toLowerCase()}`;
  });
}

/**
 * Fetch decision makers for an array of companies.
 * @param {Array<{domain:string,companyName?:string}>} companies
 * @returns {Promise<Array<{companyDomain:string,fullName:string,firstName?:string,lastName?:string,title?:string,seniority?:string,linkedinUrl:string,companyName?:string,source:'prospeo'}>>}
 */
export async function getDecisionMakersForCompanies(companies = []) {
  if (!Array.isArray(companies) || companies.length === 0) {
    log.warn('No companies provided to Prospeo service');
    return [];
  }

  if (env.MOCK_MODE) {
    log.warn('MOCK_MODE enabled: generating mock decision makers for each company');
    const mockContacts = companies.flatMap((company) => getMockDecisionMakers(company));
    const dedupedMockContacts = dedupeContacts(mockContacts);
    log.info(`Prospeo mock stage: ${dedupedMockContacts.length} unique contacts returned`);
    return dedupedMockContacts;
  }

  const contacts = [];
  let totalCompanies = 0;
  let companyFailures = 0;
  let companySuccesses = 0;

  for (const company of companies) {
    totalCompanies += 1;

    try {
      const responseData = await executeRequest(company.domain);
      const mapped = mapResponse(responseData, company);
      log.info(`Prospeo stage for ${company.domain}: ${mapped.length} decision makers returned`);
      contacts.push(...mapped);
      companySuccesses += 1;
    } catch (error) {
      const responseData = error?.response?.data;
      const errorCode = responseData?.error_code;

      if (errorCode === 'NO_RESULTS') {
        log.info(`Prospeo stage for ${company.domain}: 0 decision makers returned`);
        companySuccesses += 1;
        continue;
      }

      const errorMessage = error?.message || String(error) || 'Unknown error';
      const responseBody = typeof responseData === 'string'
        ? responseData
        : responseData ? JSON.stringify(responseData) : '';
      const detail = responseData?.filter_error || responseData?.detail || errorCode || responseBody;
      log.error(`Prospeo failed for ${company.domain}: ${detail || errorMessage}`);
      companyFailures += 1;
    }
  }

  const deduped = dedupeContacts(contacts);
  log.info(`Prospeo stage complete: ${totalCompanies} companies processed, ${companySuccesses} succeeded, ${companyFailures} failed, ${deduped.length} unique contacts returned`);
  return deduped;
}
