import { runPipeline } from './pipeline/runPipeline.js';
import { log } from './utils/logger.js';

const [,, seedDomain] = process.argv;

async function main() {
  if (!seedDomain) {
    log.error('Seed company domain is required.');
    log.info('Usage: node src/index.js stripe.com');
    process.exit(1);
  }

  try {
    const summary = await runPipeline(seedDomain);
    log.success('Pipeline finished.');
    log.info(JSON.stringify(summary, null, 2));
    process.exit(0);
  } catch (error) {
    const errorMessage = error?.message || String(error) || 'Unknown error';
    log.error(`Pipeline failed: ${errorMessage}`);
    process.exit(1);
  }
}

main();
