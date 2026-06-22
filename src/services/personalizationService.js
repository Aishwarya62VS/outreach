import { log } from '../utils/logger.js';
import { generateOutreachEmail } from '../templates/outreachTemplate.js';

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
 * Build personalized outreach preview emails for a list of verified leads.
 * @param {Array<VerifiedLead>} leads
 * @returns {Array<OutreachPreview>}
 */
/**
 * Build personalized outreach previews from verified leads.
 * @param {Array<{companyDomain:string,fullName:string,firstName?:string,title?:string,linkedinUrl?:string,email:string,companyName?:string}>} leads
 * @returns {Array<{companyDomain:string,recipientName:string,recipientEmail:string,subject:string,body:string}>}
 */
export function buildOutreachPreview(leads = []) {
  if (!Array.isArray(leads) || leads.length === 0) {
    log.warn('No leads provided to personalization service');
    return [];
  }

  const previews = [];
  const seenEmails = new Set();
  let skipped = 0;

  for (const lead of leads) {
    if (!lead?.email) {
      skipped += 1;
      continue;
    }

    const emailKey = lead.email.trim().toLowerCase();
    if (seenEmails.has(emailKey)) {
      skipped += 1;
      continue;
    }

    seenEmails.add(emailKey);
    const outreach = generateOutreachEmail(lead);
    const recipientName = lead.firstName || lead.fullName || 'there';

    previews.push({
      companyDomain: lead.companyDomain,
      recipientName,
      recipientEmail: lead.email,
      subject: outreach.subject,
      body: outreach.body
    });
  }

  log.info(`Personalization stage: ${leads.length} leads in, ${previews.length} previews created, ${skipped} skipped`);
  return previews;
}
