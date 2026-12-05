'use strict';
const { checkProduction } = require('./config.cjs');
const { createEmailDelivery } = require('../email-delivery.cjs');
(async () => {
  const result = checkProduction();
  if (result.ok && process.argv.includes('--smtp')) {
    try {
      await createEmailDelivery().verify();
      result.smtpVerified = true;
    } catch (error) {
      result.ok = false;
      result.codes.push(error.code || 'SMTP_VERIFICATION_FAILED');
    }
  }
  console.log(JSON.stringify(result));
  if (!result.ok) process.exitCode = 1;
})().catch(() => {
  console.error('PRODUCTION_CHECK_FAILED');
  process.exitCode = 1;
});
