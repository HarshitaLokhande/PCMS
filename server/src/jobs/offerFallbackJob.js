// D89, D95, D143: offer-choice fallback every 5 minutes. Same function as the lazy checks.
const offerChoice = require('../services/offerChoiceService');
const logger = require('../utils/logger');

const OFFER_FALLBACK_SCHEDULE = '*/5 * * * *';

async function runOfferFallback(now = new Date()) {
  try {
    const result = await offerChoice.resolveExpiredChoices({ now });
    if (result.resolvedStudents > 0) {
      logger.info(`Offer fallback job resolved ${result.resolvedStudents} student(s)`);
    }
    return result;
  } catch (err) {
    logger.error(`Offer fallback job failed: ${(err && err.name) || 'Error'}`);
    return { resolvedStudents: 0 };
  }
}

module.exports = { OFFER_FALLBACK_SCHEDULE, runOfferFallback };
