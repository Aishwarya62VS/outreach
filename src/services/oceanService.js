/**
 * Ocean.io integration service
 *
 * Input: seedDomain (string)
 * Output: Promise<Array<{domain:string, companyName?:string, source:'ocean'}>>
 *
 * API docs: https://docs.ocean.io/search/searchCompaniesV3
 *
 * Pagination / rate-limit handling:
 *   - pagination should be implemented inside executeRequest when the API returns page cursors or next links
 *   - rate-limit handling is supported through retryAsync with 429 retry logic
 */

import axios from 'axios';
import { retryAsync } from '../utils/retry.js';
import { dedupeCompaniesByDomain } from '../utils/dedupe.js';
import { normalizeDomain } from '../utils/validators.js';
import { log } from '../utils/logger.js';
import env from '../config/env.js';

function buildRequestPayload(seedDomain) {
  const normalizedSeedDomain = normalizeDomain(seedDomain);
  return {
    size: env.MAX_SIMILAR_COMPANIES,
    companiesFilters: {
      lookalikeDomains: [normalizedSeedDomain],
      excludeDomains: [normalizedSeedDomain]
    },
    fields: ['domain', 'name']
  };
}

function buildHeaders() {
  return {
    'X-Api-Token': env.OCEAN_API_KEY,
    'Content-Type': 'application/json'
  };
}

function getEndpoint() {
  return `${env.OCEAN_BASE_URL.replace(/\/$/, '')}/v3/search/companies`;
}

async function executeRequest(payload) {
  const url = getEndpoint();
  const headers = buildHeaders();

  return retryAsync(async () => {
    log.info(`Calling Ocean.io endpoint: POST ${url}`);
    const response = await axios.post(url, payload, {
      headers,
      timeout: 10000
    });
    log.info(`Ocean.io returned HTTP ${response.status}`);
    return response.data;
  });
}

function getMockSimilarCompanies(seedDomain) {
  log.warn('MOCK_MODE enabled: returning sample similar companies from Ocean service');
  const normalized = normalizeDomain(seedDomain);
  return [
    { domain: `app.${normalized}`, companyName: 'AppLabs', source: 'ocean' },
    { domain: `data.${normalized}`, companyName: 'DataPulse', source: 'ocean' },
    { domain: `cloud.${normalized}`, companyName: 'Cloudflux', source: 'ocean' },
    { domain: `growth.${normalized}`, companyName: 'Growthflow', source: 'ocean' },
    { domain: `ai.${normalized}`, companyName: 'AIMomentum', source: 'ocean' }
  ];
}

function mapResponse(responseData) {
  const candidates = responseData?.companies || responseData?.results || [];
  const inputCount = Array.isArray(candidates) ? candidates.length : 0;

  const mapped = candidates
    .map((item) => {
      const company = item?.company || item;
      const domain = normalizeDomain(company.domain || company.company_domain || company.website || '');
      if (!domain) return null;

      return {
        domain,
        companyName: company.name || company.company_name || company.title || '',
        source: 'ocean'
      };
    })
    .filter(Boolean);

  const unique = dedupeCompaniesByDomain(mapped);
  const output = unique.slice(0, env.MAX_SIMILAR_COMPANIES);

  log.info(`Ocean stage: ${inputCount} candidates received, ${output.length} valid similar companies returned`);
  return output;
}

/**
 * Fetch similar companies from Ocean.io or mock data when enabled.
 * @param {string} seedDomain
 * @returns {Promise<Array<{domain:string,companyName?:string,source:'ocean'}>>}
 */
export async function getSimilarCompanies(seedDomain) {
  if (!seedDomain || typeof seedDomain !== 'string') {
    throw new Error('seedDomain is required and must be a string');
  }

  if (env.MOCK_MODE) {
    return getMockSimilarCompanies(seedDomain);
  }

  try {
    const payload = buildRequestPayload(seedDomain);
    const responseData = await executeRequest(payload);
    return mapResponse(responseData);
  } catch (error) {
    // Log full error context for debugging
    const status = error?.response?.status;
    const statusText = error?.response?.statusText || '';
    const responseData = error?.response?.data;
    const errorCode = error?.code;
    const errorMessage = error?.message || String(error) || 'Unknown error';
    const url = getEndpoint();

    let fullErrorContext = `Ocean.io service failed:\n  Domain: ${seedDomain}\n  Endpoint: POST ${url}\n  Error: ${errorMessage}`;
    if (status) {
      fullErrorContext += `\n  HTTP Status: ${status} ${statusText}`;
      if (responseData) {
        const bodyStr = typeof responseData === 'string' ? responseData : JSON.stringify(responseData);
        fullErrorContext += `\n  Response Body: ${bodyStr.substring(0, 300)}`;
      }
    }
    if (errorCode) {
      fullErrorContext += `\n  Error Code: ${errorCode}`;
    }

    log.error(fullErrorContext);
    return [];
  }
}
