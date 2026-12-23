const { run } = require('./_monthly');

exports.handler = async () => {
  if (process.env.SD_MONTHLY_ENABLED !== 'yes') {
    return {
      statusCode: 200,
      body: JSON.stringify({ skipped: true, reason: 'Set SD_MONTHLY_ENABLED=yes to activate scheduled monitoring.' }),
    };
  }
  await run();
  return { statusCode: 200, body: JSON.stringify({ ok: true }) };
};
