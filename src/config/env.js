import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/**
 * Parse a string value to a number.
 * @param {string|undefined} value
 * @param {number} fallback
 * @returns {number}
 */
function parseIntEnv(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

/**
 * Parse a boolean environment variable.
 * @param {string|undefined} value
 * @param {boolean} fallback
 * @returns {boolean}
 */
function parseBoolEnv(value, fallback) {
  if (typeof value !== 'string') return fallback;
  const normalized = value.trim().toLowerCase();
  if (['true', '1', 'yes', 'y'].includes(normalized)) return true;
  if (['false', '0', 'no', 'n'].includes(normalized)) return false;
  return fallback;
}

const mockModeEnabled = parseBoolEnv(process.env.MOCK_MODE, false);

const requiredVars = [
  'BREVO_SENDER_EMAIL',
  'BREVO_SENDER_NAME'
];

if (!mockModeEnabled) {
  requiredVars.push(
    'OCEAN_API_KEY',
    'OCEAN_BASE_URL',
    'PROSPEO_API_KEY',
    'PROSPEO_BASE_URL',
    'ROCKETREACH_API_KEY',
    'ROCKETREACH_BASE_URL',
    'BREVO_API_KEY',
    'BREVO_BASE_URL'
  );
}

const missing = requiredVars.filter((key) => !process.env[key] || process.env[key].trim() === '');
if (missing.length > 0) {
  throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
}


const env = {
  OCEAN_API_KEY: process.env.OCEAN_API_KEY,
  OCEAN_BASE_URL: process.env.OCEAN_BASE_URL,
  PROSPEO_API_KEY: process.env.PROSPEO_API_KEY,
  PROSPEO_BASE_URL: process.env.PROSPEO_BASE_URL,
  ROCKETREACH_API_KEY: process.env.ROCKETREACH_API_KEY,
  ROCKETREACH_BASE_URL: process.env.ROCKETREACH_BASE_URL,
  BREVO_API_KEY: process.env.BREVO_API_KEY,
  BREVO_BASE_URL: process.env.BREVO_BASE_URL,
  BREVO_SENDER_EMAIL: process.env.BREVO_SENDER_EMAIL,
  BREVO_SENDER_NAME: process.env.BREVO_SENDER_NAME,
  DATA_DIR: process.env.DATA_DIR || 'data',
  DEFAULT_EMAIL_SUBJECT: process.env.DEFAULT_EMAIL_SUBJECT || 'Opportunity to connect',
  MAX_SIMILAR_COMPANIES: parseIntEnv(process.env.MAX_SIMILAR_COMPANIES, 10),
  MAX_CONTACTS_PER_COMPANY: parseIntEnv(process.env.MAX_CONTACTS_PER_COMPANY, 3),
  DRY_RUN: parseBoolEnv(process.env.DRY_RUN, false),
  MOCK_MODE: parseBoolEnv(process.env.MOCK_MODE, false)
};

export default env;
