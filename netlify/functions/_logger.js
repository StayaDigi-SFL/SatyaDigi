const crypto = require('crypto');

function createLogger(fnName, event) {
  const requestId = event?.headers?.['x-nf-request-id'] || crypto.randomUUID();
  const start = Date.now();
  const ip = event?.headers?.['x-forwarded-for']?.split(',')[0]?.trim() || 'unknown';

  function emit(level, msg, extra = {}) {
    const entry = {
      ts: new Date().toISOString(),
      level,
      fn: fnName,
      requestId,
      method: event?.httpMethod || 'UNKNOWN',
      ip,
      durationMs: Date.now() - start,
      msg,
      ...extra,
    };
    const line = JSON.stringify(entry);
    if (level === 'error') console.error(line);
    else console.log(line);
  }

  return {
    requestId,
    info: (msg, extra) => emit('info', msg, extra),
    warn: (msg, extra) => emit('warn', msg, extra),
    error: (msg, err, extra) => emit('error', msg, { error: err?.message || String(err), ...extra }),
  };
}

module.exports = { createLogger };
