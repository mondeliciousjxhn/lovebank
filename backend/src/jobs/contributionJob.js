const { ensureGenerated } = require('../services/contributionGenerationService');

const ONE_HOUR = 60 * 60 * 1000;

async function runOnce() {
  try {
    const result = await ensureGenerated();
    if (result.periodsCreated || result.contributionsCreated || result.statusesUpdated) {
      console.log('Contribution cutoffs updated:', result);
    }
  } catch (err) {
    console.error('Contribution generation failed:', err.message);
  }
}

// Runs when the server starts and then every hour. Generation is also triggered whenever
// contribution pages are opened, so records are never missing even if the server was asleep.
function startContributionJob() {
  runOnce();
  const timer = setInterval(runOnce, ONE_HOUR);
  timer.unref();
}

module.exports = { startContributionJob };
