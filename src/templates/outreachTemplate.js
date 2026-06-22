import env from '../config/env.js';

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
 * @typedef {Object} OutreachEmail
 * @property {string} subject
 * @property {string} body
 */

function generateSubject(lead) {
  const firstName = lead.firstName || lead.fullName.split(' ')[0];
  const company = lead.companyName || lead.companyDomain;

  const subjects = [
    `Quick thought for ${firstName}`,
    `${firstName} - possible fit at ${company}?`,
    `Connecting with ${company} leaders`,
    `A conversation with ${firstName}`
  ];

  return subjects[Math.floor(Math.random() * subjects.length)];
}

function generateBody(lead) {
  const firstName = lead.firstName || lead.fullName.split(' ')[0] || 'there';
  const company = lead.companyName || lead.companyDomain || 'your organization';
  const senderName = env.BREVO_SENDER_NAME || 'The Outreach Team';

  const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
  <p>Hi ${firstName},</p>
  
  <p>I came across your profile and was impressed by your background at <strong>${company}</strong>.</p>
  
  <p>We work with scaling B2B companies to improve how they identify and connect with decision makers. I think there might be a fit here.</p>
  
  <p>Would you be open to a brief 15-minute call next week to explore? No pressure if the timing doesn't work.</p>
  
  <p>
    Best,<br/>
    <strong>${senderName}</strong>
  </p>
</body>
</html>`;

  return htmlContent;
}

/**
 * Generate a personalized cold outreach email for a verified lead.
 * @param {VerifiedLead} lead
 * @returns {OutreachEmail}
 */
export function generateOutreachEmail(lead) {
  const subject = generateSubject(lead);
  const body = generateBody(lead);

  return {
    subject,
    body
  };
}
