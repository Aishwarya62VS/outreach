# Outreach Engine

Automated cold outreach pipeline CLI for discovering lookalike companies, identifying decision makers, verifying emails, and generating personalized outreach.

## Project Overview

This repository contains a Node.js command-line application that orchestrates a multi-stage outbound pipeline. Given a seed company domain, it:

1. discovers similar companies
2. finds senior decision makers
3. validates email addresses
4. creates personalized outreach content
5. sends email campaigns

The architecture is designed to keep third-party API integration logic isolated, preserve data artifacts at each stage, and make demo/mock mode easy to enable.

## Pipeline Architecture

The pipeline is implemented in `src/pipeline/runPipeline.js` as a series of composable stages:

- `getSimilarCompanies` — fetches lookalike companies from Ocean.io
- `getDecisionMakersForCompanies` — retrieves senior contacts via Prospeo
- `resolveVerifiedEmails` — verifies email addresses through RocketReach
- `buildOutreachPreview` — generates personalized email drafts
- `sendOutreachEmails` — delivers outreach via Brevo

Each stage writes a JSON artifact to `DATA_DIR` so progress can be inspected independently.

## Tech Stack

- Node.js (ESM)
- `axios` for HTTP requests
- `dotenv` for environment configuration
- `commander` for CLI parsing
- Custom utility modules for retry, validation, deduplication, and logging

## Folder Structure

```
.
├── .env
├── .env.example
├── README.md
├── package.json
├── src
│   ├── config
│   │   └── env.js
│   ├── index.js
│   ├── pipeline
│   │   └── runPipeline.js
│   ├── services
│   │   ├── brevoService.js
│   │   ├── rocketReachService.js
│   │   ├── oceanService.js
│   │   ├── personalizationService.js
│   │   └── prospeoService.js
│   ├── templates
│   │   └── outreachTemplate.js
│   └── utils
│       ├── dedupe.js
│       ├── fileStore.js
│       ├── logger.js
│       ├── retry.js
│       └── validators.js
└── node_modules
```

## Environment Variables

Copy `.env.example` to `.env` and fill in the required credentials.

Required variables:

- `OCEAN_API_KEY`
- `OCEAN_BASE_URL`
- `PROSPEO_API_KEY`
- `PROSPEO_BASE_URL`
- `ROCKETREACH_API_KEY`
- `ROCKETREACH_BASE_URL`
- `BREVO_API_KEY`
- `BREVO_BASE_URL`
- `BREVO_SENDER_EMAIL`
- `BREVO_SENDER_NAME`

Optional runtime configuration:

- `DATA_DIR` — directory for JSON artifacts (`data` by default)
- `MAX_SIMILAR_COMPANIES` — max companies returned by Ocean stage
- `MAX_CONTACTS_PER_COMPANY` — max contacts per company from Prospeo
- `DRY_RUN` — if `true`, email sending is skipped
- `MOCK_MODE` — if `true`, all third-party calls are mocked for demo mode

## How to Run

Install dependencies:

```bash
npm install
```

Prepare environment:

```bash
cp .env.example .env
```

Run the pipeline:

```bash
npm start -- stripe.com
```

Or directly with Node:

```bash
node src/index.js stripe.com
```

## Example CLI Command

```bash
npm start -- stripe.com
```

This runs the pipeline for the seed domain `stripe.com`.

## What Each Stage Does

### 1. Similar Company Discovery
`src/services/oceanService.js`

- Queries Ocean.io for companies similar to the seed domain
- Normalizes domains and deduplicates results
- Returns a fixed list of lookalike companies

### 2. Decision Maker Lookup
`src/services/prospeoService.js`

- Queries Prospeo for senior contacts at each company
- Filters for executive and leadership roles
- Normalizes contact names and LinkedIn URLs
- Deduplicates by LinkedIn URL or contact identity

### 3. Email Verification
`src/services/rocketReachService.js`

- Verifies contact emails via RocketReach
- Supports LinkedIn URL lookup and name+company domain lookup
- Ensures returned emails are syntactically valid
- Deduplicates verified leads by email address

### 4. Outreach Personalization
`src/services/personalizationService.js`

- Uses a template to create subject and HTML body
- Builds a preview object with email and recipient data
- Skips leads with invalid or duplicate email addresses

### 5. Email Delivery
`src/services/brevoService.js`

- Sends personalized outreach through Brevo
- Logs sent/skipped/failed sends
- Returns structured results for each recipient

## Safety Checkpoint Behavior

Before sending actual emails, the pipeline prints a summary and sample recipients.

- If `DRY_RUN=true`, the send stage is automatically skipped
- Otherwise, the CLI prompts the user for confirmation before dispatch
- If the user declines, the pipeline exits with `status: cancelled`

## Error Handling and Retry Strategy

- All third-party HTTP calls are wrapped with a retry strategy in `src/utils/retry.js`
- Retry logic covers:
  - HTTP 429 rate limits
  - 5xx server errors
  - transient network failures
- Non-retryable errors fail fast and are logged
- Each stage returns empty results on failure so the pipeline can continue safely when appropriate

## Mock Mode for Demos

Enable `MOCK_MODE=true` in `.env` to demo the pipeline without live API dependencies.

When enabled:

- Ocean returns 5 realistic mock similar companies
- Prospeo returns 2–3 mock decision makers per company
- RocketReach returns realistic mock verified emails
- Brevo returns fake sent results instead of sending real emails

Mock mode preserves the same output shapes as live mode and clearly logs when mock behavior is active.

## Known Assumptions / TODOs for API Doc Mapping

The service modules are intentionally built with a generic integration structure, but the following API details still need confirmation:

- Exact Ocean.io endpoint path, request payload and response schema
- Prospeo request payload fields and pagination behavior
- RocketReach endpoint, lookup strategy support (LinkedIn URL vs name+company), and response field names
- Brevo SMTP payload schema, send response keys, and optional personalization fields

These TODOs are noted in the service code and can be updated once official API documentation is available.

## Demo Walkthrough

### Command to run

```bash
MOCK_MODE=true npm start -- stripe.com
```

If you want to run the same flow against live services, remove `MOCK_MODE=true` and ensure API credentials are configured.

### What happens stage-by-stage

1. **Discover similar companies**
   - `src/services/oceanService.js` queries Ocean.io or returns mock companies in `MOCK_MODE`
   - writes `data/similarCompanies.json`
2. **Find decision makers**
   - `src/services/prospeoService.js` resolves senior contacts for each company
   - writes `data/contacts.json`
3. **Verify emails**
   - `src/services/rocketReachService.js` validates each contact's email via RocketReach
   - writes `data/verifiedEmails.json`
4. **Build outreach content**
   - `src/services/personalizationService.js` creates subject/body previews
   - writes `data/outreachPreview.json`
5. **Send or simulate**
   - `src/services/brevoService.js` delivers emails or returns mock results
   - writes `data/sentEmails.json`

### Safety checkpoint

The pipeline pauses before the send stage and prompts for confirmation unless `DRY_RUN=true`. This gives you a clean opportunity to review recipients and cancel before any delivery attempts.

---

This README is designed for an interviewer reviewing the repo to understand the end-to-end approach, the integration strategy, and the demo-friendly mock capability. 