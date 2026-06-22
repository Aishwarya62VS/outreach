import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { log } from '../utils/logger.js';
import { saveJson } from '../utils/fileStore.js';
import { isValidDomain, normalizeDomain } from '../utils/validators.js';
import {
  dedupeCompaniesByDomain,
  dedupeContactsByLinkedinOrEmail,
  dedupeVerifiedLeadsByEmail
} from '../utils/dedupe.js';
import { getSimilarCompanies } from '../services/oceanService.js';
import { getDecisionMakersForCompanies } from '../services/prospeoService.js';
import { resolveVerifiedEmails } from '../services/rocketReachService.js';
import { buildOutreachPreview } from '../services/personalizationService.js';
import { sendOutreachEmails } from '../services/brevoService.js';
import env from '../config/env.js';

/**
 * @typedef {Object} SimilarCompany
 * @property {string} domain
 * @property {string} [companyName]
 * @property {'ocean'} [source]
 */

/**
 * @typedef {Object} Contact
 * @property {string} companyDomain
 * @property {string} fullName
 * @property {string} [firstName]
 * @property {string} [lastName]
 * @property {string} [title]
 * @property {string} [seniority]
 * @property {string} [linkedinUrl]
 * @property {string} [companyName]
 * @property {'prospeo'} [source]
 */

/**
 * @typedef {Object} VerifiedLead
 * @property {string} companyDomain
 * @property {string} fullName
 * @property {string} [firstName]
 * @property {string} [title]
 * @property {string} [linkedinUrl]
 * @property {string} email
 * @property {string} [companyName]
 * @property {'rocketreach'} [source]
 */

/**
 * @typedef {Object} OutreachPreview
 * @property {string} companyDomain
 * @property {string} recipientName
 * @property {string} recipientEmail
 * @property {string} subject
 * @property {string} body
 */

/**
 * @typedef {Object} SentEmailResult
 * @property {string} recipientEmail
 * @property {string} recipientName
 * @property {string} companyDomain
 * @property {'sent'|'failed'|'skipped'} status
 * @property {string} [providerMessageId]
 * @property {string} [error]
 */

/**
 * Ask the user for a yes/no confirmation.
 * @param {string} prompt
 * @returns {Promise<boolean>}
 */
async function askConfirmation(prompt) {
  const rl = readline.createInterface({ input, output });
  const answer = await rl.question(`${prompt} (Y/N): `);
  rl.close();
  return answer.trim().toLowerCase() === 'y';
}

/**
 * @typedef {Object} PipelineSummary
 * @property {string} seedDomain
 * @property {number} similarCompanies
 * @property {number} contacts
 * @property {number} verifiedLeads
 * @property {number} outreachPreview
 * @property {number} sentEmails
 * @property {number} failedEmails
 * @property {number} skippedEmails
 * @property {'completed'|'cancelled'|'stopped'} status
 * @property {string} [reason]
 */

/**
 * Run the outreach pipeline from domain input through send stage.
 * @param {string} seedDomain
 * @returns {Promise<PipelineSummary>}
 */
export async function runPipeline(seedDomain) {
  if (!seedDomain || typeof seedDomain !== 'string') {
    throw new Error('seedDomain is required and must be a string');
  }

  const normalizedSeedDomain = normalizeDomain(seedDomain);

  if (!isValidDomain(normalizedSeedDomain)) {
    throw new Error(`Invalid seed domain: ${seedDomain}`);
  }

  log.stage(`Starting outreach pipeline for ${normalizedSeedDomain}`);
  if (env.MOCK_MODE) {
    log.warn('MOCK_MODE enabled: demo mode will use sample data and avoid live API calls.');
  }
  if (env.DRY_RUN && !env.MOCK_MODE) {
    log.warn('DRY_RUN enabled: the send stage will be simulated without sending real emails.');
  }

  log.stage('Stage 1: Discover similar companies');
  const rawCompanies = await getSimilarCompanies(normalizedSeedDomain);
  const similarCompanies = dedupeCompaniesByDomain(rawCompanies);
  await saveJson('similarCompanies.json', similarCompanies, env.DATA_DIR);

  if (similarCompanies.length === 0) {
    const reason = 'No similar companies found';
    log.warn(reason);
    return {
      seedDomain: normalizedSeedDomain,
      similarCompanies: 0,
      contacts: 0,
      verifiedLeads: 0,
      outreachPreview: 0,
      sentEmails: 0,
      failedEmails: 0,
      skippedEmails: 0,
      status: 'stopped',
      reason
    };
  }

  log.stage('Stage 2: Enrich companies with decision makers');
  const rawContacts = await getDecisionMakersForCompanies(similarCompanies);
  const contacts = dedupeContactsByLinkedinOrEmail(rawContacts);
  await saveJson('contacts.json', contacts, env.DATA_DIR);

  if (contacts.length === 0) {
    const reason = 'No decision makers found';
    log.warn(reason);
    return {
      seedDomain: normalizedSeedDomain,
      similarCompanies: similarCompanies.length,
      contacts: 0,
      verifiedLeads: 0,
      outreachPreview: 0,
      sentEmails: 0,
      failedEmails: 0,
      skippedEmails: 0,
      status: 'stopped',
      reason
    };
  }

  log.stage('Stage 3: Verify contact emails');
  const rawLeads = await resolveVerifiedEmails(contacts);
  const verifiedLeads = dedupeVerifiedLeadsByEmail(rawLeads);
  await saveJson('verifiedEmails.json', verifiedLeads, env.DATA_DIR);

  if (verifiedLeads.length === 0) {
    const reason = 'No verified emails found';
    log.warn(reason);
    return {
      seedDomain: normalizedSeedDomain,
      similarCompanies: similarCompanies.length,
      contacts: contacts.length,
      verifiedLeads: 0,
      outreachPreview: 0,
      sentEmails: 0,
      failedEmails: 0,
      skippedEmails: 0,
      status: 'stopped',
      reason
    };
  }

  log.stage('Stage 4: Generate personalized outreach');
  const outreachPreview = buildOutreachPreview(verifiedLeads);
  await saveJson('outreachPreview.json', outreachPreview, env.DATA_DIR);

  if (outreachPreview.length === 0) {
    const reason = 'No outreach previews generated';
    log.warn(reason);
    return {
      seedDomain: normalizedSeedDomain,
      similarCompanies: similarCompanies.length,
      contacts: contacts.length,
      verifiedLeads: verifiedLeads.length,
      outreachPreview: 0,
      sentEmails: 0,
      failedEmails: 0,
      skippedEmails: 0,
      status: 'stopped',
      reason
    };
  }

  log.info('Pipeline summary before send:');
  log.info(`  Similar companies found: ${similarCompanies.length}`);
  log.info(`  Contacts found: ${contacts.length}`);
  log.info(`  Verified emails found: ${verifiedLeads.length}`);
  log.info(`  Emails ready to send: ${outreachPreview.length}`);

  const sampleRecipients = outreachPreview.slice(0, 3).map((preview) => `- ${preview.recipientName} <${preview.recipientEmail}>`).join('\n');
  if (sampleRecipients) {
    log.info('Sample recipients:');
    log.info(sampleRecipients);
  }

  if (env.DRY_RUN) {
    log.warn('DRY_RUN enabled: send stage will simulate email delivery and skip actual outgoing requests.');
  }

  const confirmed = env.DRY_RUN
    ? true
    : await askConfirmation('Proceed with sending emails?');

  if (!confirmed) {
    const reason = 'User cancelled before send';
    log.warn(reason);
    await saveJson('sentEmails.json', [], env.DATA_DIR);
    return {
      seedDomain: normalizedSeedDomain,
      similarCompanies: similarCompanies.length,
      contacts: contacts.length,
      verifiedLeads: verifiedLeads.length,
      outreachPreview: outreachPreview.length,
      sentEmails: 0,
      failedEmails: 0,
      skippedEmails: 0,
      status: 'cancelled',
      reason
    };
  }

  const sendResult = await sendOutreachEmails(outreachPreview);
  const sentResults = Array.isArray(sendResult.results) ? sendResult.results : sendResult;
  const meta = sendResult.meta || {
    sent: sentResults.filter((item) => item.status === 'sent').length,
    failed: sentResults.filter((item) => item.status === 'failed').length,
    skipped: sentResults.filter((item) => item.status === 'skipped').length
  };

  await saveJson('sentEmails.json', sentResults, env.DATA_DIR);

  const sentCount = meta.sent;
  const failedCount = meta.failed;
  const skippedCount = meta.skipped;

  log.success('Email send stage complete');
  log.info(`  Sent: ${sentCount}`);
  log.info(`  Failed: ${failedCount}`);
  log.info(`  Skipped: ${skippedCount}`);

  return {
    seedDomain: normalizedSeedDomain,
    similarCompanies: similarCompanies.length,
    contacts: contacts.length,
    verifiedLeads: verifiedLeads.length,
    outreachPreview: outreachPreview.length,
    sentEmails: sentCount,
    failedEmails: failedCount,
    skippedEmails: skippedCount,
    status: 'completed'
  };
}
