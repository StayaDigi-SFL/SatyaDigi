const net = require('node:net');
const dns = require('node:dns').promises;
const http = require('node:http');
const https = require('node:https');
const zlib = require('node:zlib');

const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const decoders = {gzip:zlib.createGunzip, 'x-gzip':zlib.createGunzip, deflate:zlib.createInflate, br:zlib.createBrotliDecompress};
const CERTIFICATE_ERRORS = new Set(['CERT_HAS_EXPIRED','CERT_NOT_YET_VALID','CERT_REVOKED','CERT_UNTRUSTED',
  'DEPTH_ZERO_SELF_SIGNED_CERT','SELF_SIGNED_CERT_IN_CHAIN','ERR_TLS_CERT_ALTNAME_INVALID',
  'UNABLE_TO_GET_ISSUER_CERT','UNABLE_TO_GET_ISSUER_CERT_LOCALLY','UNABLE_TO_VERIFY_LEAF_SIGNATURE']);
// Failures to connect at all. Certificate, size and destination errors are deliberately absent.
const CONNECTION_ERRORS = new Set(['ECONNREFUSED','ECONNRESET','ETIMEDOUT','EHOSTUNREACH','ENETUNREACH',
  'EPROTO','ABORT_ERR','ERR_SSL_WRONG_VERSION_NUMBER','ERR_SSL_PACKET_LENGTH_TOO_LONG']);
const certificateProblem = err => CERTIFICATE_ERRORS.has(err?.code);
const connectionProblem = err => CONNECTION_ERRORS.has(err?.code) || err?.name === 'AbortError';

const reserved = new net.BlockList();
for (const cidr of [
  '0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16',
  '172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.88.99.0/24',
  '192.168.0.0/16','198.18.0.0/15','198.51.100.0/24','203.0.113.0/24',
  '224.0.0.0/3','2001::/23','2001:db8::/32','2002::/16','3fff::/20'
]) {
  const [ip, bits] = cidr.split('/');
  reserved.addSubnet(ip, Number(bits), net.isIPv4(ip) ? 'ipv4' : 'ipv6');
}
const globalV6 = new net.BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');

function publicAddress(ip) {
  if (net.isIPv4(ip)) return !reserved.check(ip);
  // Only native global unicast. Excludes mapped, scoped and translation addresses.
  return net.isIPv6(ip) && !ip.includes('%') && globalV6.check(ip,'ipv6') && !reserved.check(ip,'ipv6');
}

async function bounded(work, ms) {
  let timer;
  try {
    return await Promise.race([work, new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error('Deadline exceeded')), ms);
    })]);
  } finally { clearTimeout(timer); }
}

function requestPage(url, address, signal, maxBytes, truncate = false) {
  return new Promise((resolve, reject) => {
    const secure = url.protocol === 'https:';
    const req = (secure ? https : http).request({
      // Connect to the validated literal. Keep HTTP routing and certificate checks on the domain.
      hostname: address, port: secure ? 443 : 80, agent: false, signal,
      ...(secure ? {servername:url.hostname, rejectUnauthorized:true} : {}),
      path: url.pathname + url.search, maxHeaderSize: 32768,
      headers: {Host:url.hostname, 'Accept-Encoding':'identity','User-Agent':'SatyaDigi-GrowScan/1.0 (+https://satyadigi.com/grow/scan)'}
    }, res => {
      const status = res.statusCode, headers = res.headers, receivedAt = Date.now();
      const stop = message => { reject(Error(message)); res.destroy(); };
      res.on('error', reject);
      res.on('aborted', () => reject(Error('Incomplete response')));
      if (status >= 300 && status < 400 && headers.location) {
        resolve({status, headers}); res.destroy(); return;
      }
      const encoding = String(headers['content-encoding'] || 'identity').trim().toLowerCase();
      if (encoding !== 'identity' && !Object.hasOwn(decoders, encoding)) return stop('Unsupported encoding');
      if (!truncate && Number(headers['content-length']) > maxBytes) return stop('Response too large');
      // Some servers compress even when asked not to. The limit applies before and after decoding.
      const body = encoding === 'identity' ? res : res.pipe(decoders[encoding]());
      const chunks = [];
      let size = 0, received = 0, done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve({status,headers,receivedAt,text:Buffer.concat(chunks).toString('utf8')});
      };
      if (body !== res) {
        body.on('error', () => stop('Invalid encoded response'));
        res.on('data', chunk => {
          received += chunk.length;
          if (!truncate && received > maxBytes) stop('Response too large');
        });
      }
      body.on('data', chunk => {
        if (done) return;
        if (size + chunk.length > maxBytes) {
          if (!truncate) return stop('Response too large');
          chunks.push(chunk.subarray(0, maxBytes - size));
          finish();
          res.destroy();
          return;
        }
        size += chunk.length;
        chunks.push(chunk);
      });
      body.on('end', finish);
    });
    req.on('error', reject);
    req.on('upgrade', (_, socket) => { socket.destroy(); reject(Error('Unexpected upgrade')); });
    req.end();
  });
}

async function safeFetchText(input, maxBytes = MAX_PAGE_BYTES, {
  lookup = dns.lookup, request = requestPage, timeout = 6000, truncate = false, requiredOrigin
} = {}) {
  const start = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    let url = new URL(input);
    for (let redirects = 0; redirects <= 4; redirects++) {
      if (requiredOrigin && url.origin!==requiredOrigin) throw Error('Unexpected sitemap origin');
      if (!['http:', 'https:'].includes(url.protocol) || url.port || url.username || url.password ||
          !url.hostname.includes('.') || net.isIP(url.hostname) || !/^[a-z0-9.-]+$/i.test(url.hostname) ||
          /(^|\.)(localhost|local|internal|arpa)\.?$/i.test(url.hostname) || url.href.length > 4096)
        throw Error('Invalid destination');
      const records = await bounded(lookup(url.hostname, {all:true}), Math.min(3500,timeout-(Date.now()-start)));
      if (!records.length || !records.every(r => publicAddress(r.address))) throw Error('Destination unavailable');
      ctrl.signal.throwIfAborted();
      const target = records.find(r => net.isIPv4(r.address)) || records[0];
      const res = await request(url, target.address, ctrl.signal, maxBytes, truncate);
      if (res.status >= 300 && res.status < 400 && res.headers.location) {
        url = new URL(res.headers.location, url);
        continue;
      }
      return {...res,finalUrl:url.href,redirects,elapsedMs:(res.receivedAt ?? Date.now())-start};
    }
    throw Error('Redirect limit exceeded');
  } finally { clearTimeout(timer); }
}

module.exports = {publicAddress, bounded, safeFetchText, requestPage, certificateProblem, connectionProblem};
