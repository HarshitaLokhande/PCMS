const config = require('../config/env');
const logger = require('../utils/logger');

const isDevLike = () => config.nodeEnv !== 'production' && config.nodeEnv !== 'test';

// Real email delivery (Nodemailer) comes on Day 9. Until then the reset token is only
// printed in development, so password reset does not work in production yet (D32).
async function sendPasswordResetEmail({ to, token }) {
  if (!isDevLike()) return;
  logger.info(`[DEV MAIL] password reset for ${to}: ${token}`);
}

module.exports = { sendPasswordResetEmail };
