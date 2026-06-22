/**
 * Brevo integration service
 *
 * Input: array of outreach previews with {companyDomain:string, recipientName:string, recipientEmail:string, subject:string, body:string}
 * Output: Promise<{results:Array<{recipientEmail:string, recipientName:string, companyDomain:string, status:'sent'|'failed'|'skipped', providerMessageId?:string, error?:string}>, meta:{sent:number, failed:number, skipped:number}}>
 *
 * API docs: https://developers.brevo.com/reference/sendtransacemail
 *
 * Pagination / rate-limit handling:
 *   - pagination is not typically needed for single-message send calls
 *   - rate-limit handling is supported through retryAsync on 429 or transient HTTP errors
 */

import axios from 'axios';
import { retryAsync } from '../utils/retry.js';
import { isValidEmail } from '../utils/validators.js';
import { log } from '../utils/logger.js';
import env from '../config/env.js';

function buildRequestPayload(preview) {
  return {
    sender: {
      email: env.BREVO_SENDER_EMAIL,
      name: env.BREVO_SENDER_NAME
    },
    to: [{
      email: preview.recipientEmail,
      name: preview.recipientName
    }],
    subject: preview.subject,
    htmlContent: preview.body,
    headers: {
      'X-Mailer': 'outreach-engine',
      'X-Company-Domain': preview.companyDomain
    }
  };
}

function buildHeaders() {
  return {
    'api-key': env.BREVO_API_KEY,
    'Content-Type': 'application/json',
    Accept: 'application/json'
  };
}

function getEndpoint() {
  return `${env.BREVO_BASE_URL.replace(/\/$/, '')}/v3/smtp/email`;
}

async function executeRequest(preview) {
  const url = getEndpoint();
  const headers = buildHeaders();
  const payload = buildRequestPayload(preview);

  return retryAsync(async () => {
    log.info(`Calling Brevo endpoint ${url} for ${preview.recipientEmail}`);
    const response = await axios.post(url, payload, {
      headers,
      timeout: 10000
    });
    return response.data;
  });
}

function mapResponse(preview, responseData) {
  const providerMessageId = responseData?.messageId || responseData?.id || '';
  return {
    recipientEmail: preview.recipientEmail,
    recipientName: preview.recipientName,
    companyDomain: preview.companyDomain,
    status: 'sent',
    providerMessageId
  };
}

function buildFailureResult(preview, error) {
  return {
    recipientEmail: preview.recipientEmail || 'unknown',
    recipientName: preview.recipientName || 'unknown',
    companyDomain: preview.companyDomain || 'unknown',
    status: 'failed',
    error: error?.message || 'Unknown error'
  };
}

function buildSkippedResult(preview, reason) {
  return {
    recipientEmail: preview.recipientEmail || 'unknown',
    recipientName: preview.recipientName || 'unknown',
    companyDomain: preview.companyDomain || 'unknown',
    status: 'skipped',
    error: reason
  };
}

async function getMockSendResult(preview, index) {
  log.warn(`MOCK_MODE enabled: generating fake send result for ${preview.recipientEmail}`);
  return {
    recipientEmail: preview.recipientEmail,
    recipientName: preview.recipientName,
    companyDomain: preview.companyDomain,
    status: 'sent',
    providerMessageId: `mock-${Date.now()}-${index}`
  };
}

async function sendSingleEmail(preview, index) {
  if (!isValidEmail(preview.recipientEmail)) {
    log.warn(`Skipping ${preview.recipientName || preview.recipientEmail}: invalid email format`);
    return buildSkippedResult(preview, 'Invalid email format');
  }

  if (env.MOCK_MODE) {
    return getMockSendResult(preview, index);
  }

  try {
    const responseData = await executeRequest(preview);
    return mapResponse(preview, responseData);
  } catch (error) {
    const errorMessage = error?.message || String(error) || 'Unknown error';
    const responseData = error?.response?.data;
    const detail = responseData?.message || responseData?.code;
    log.error(`Brevo failed for ${preview.recipientEmail}: ${detail || errorMessage}`);
    return buildFailureResult(preview, error);
  }
}

/**
 * Send personalized outreach emails through Brevo or simulate delivery.
 * @param {Array<{companyDomain:string,recipientName:string,recipientEmail:string,subject:string,body:string}>} emailPreviews
 * @returns {Promise<{results:Array<{recipientEmail:string,recipientName:string,companyDomain:string,status:'sent'|'failed'|'skipped',providerMessageId?:string,error?:string}>,meta:{sent:number,failed:number,skipped:number}}>} 
 */
export async function sendOutreachEmails(emailPreviews = []) {
  if (!Array.isArray(emailPreviews) || emailPreviews.length === 0) {
    log.warn('No email previews provided to Brevo service');
    return { results: [], meta: { sent: 0, failed: 0, skipped: 0 } };
  }

  if (env.DRY_RUN && !env.MOCK_MODE) {
    log.warn('DRY_RUN enabled: Brevo will not be called and emails will be simulated.');
  }

  if (env.MOCK_MODE) {
    log.warn('MOCK_MODE enabled: Brevo responses are simulated for demo output.');
  }

  log.stage(`Sending ${emailPreviews.length} outreach emails via Brevo`);

  const results = [];
  let sent = 0;
  let failed = 0;
  let skipped = 0;

  for (const [index, preview] of emailPreviews.entries()) {
    if (env.DRY_RUN && !env.MOCK_MODE) {
      log.info(`[DRY RUN] Would send email to ${preview.recipientEmail}`);
      const dryResult = buildSkippedResult(preview, 'DRY_RUN');
      results.push(dryResult);
      skipped += 1;
      continue;
    }

    const result = await sendSingleEmail(preview, index);
    results.push(result);

    if (result.status === 'sent') sent += 1;
    if (result.status === 'failed') failed += 1;
    if (result.status === 'skipped') skipped += 1;
  }

  log.info(`Brevo send summary: ${sent} sent, ${failed} failed, ${skipped} skipped`);
  return { results, meta: { sent, failed, skipped } };
}
