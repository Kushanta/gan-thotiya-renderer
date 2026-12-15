const https = require('https');
const http = require('http');

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function requestOnce(url, timeoutMs = 28000, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https') ? https : http;
    const req = lib.get(url, {
      timeout: timeoutMs,
      headers: {
        'User-Agent': 'GanThotiyaWaterMonitor/2.0 (SriLankaPublicEarlyWarning)',
        'Accept': 'application/json, text/csv, text/html, application/pdf, */*'
      }
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && maxRedirects > 0) {
        res.resume();
        const nextUrl = new URL(res.headers.location, url).href;
        return resolve(requestOnce(nextUrl, timeoutMs, maxRedirects - 1));
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const buffer = Buffer.concat(chunks);
        resolve({
          url,
          status: res.statusCode,
          contentType: res.headers['content-type'] || '',
          buffer,
          text: buffer.toString('utf8')
        });
      });
    });

    req.on('timeout', () => {
      req.destroy();
      reject(new Error(`Timeout after ${timeoutMs}ms fetching ${url}`));
    });
    req.on('error', (err) => {
      const code = err.code || (err.cause && err.cause.code) || '';
      reject(new Error(`${code ? code + ': ' : ''}${err.message}`));
    });
  });
}

async function fetchWithRetry(url, { retries = 2, timeoutMs = 28000, backoffMs = 1000 } = {}) {
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await requestOnce(url, timeoutMs);
      if (res.status >= 200 && res.status < 300) return res;
      if (res.status === 429 || res.status >= 500) {
        throw new Error(`HTTP ${res.status}`);
      }
      throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await sleep(backoffMs * Math.pow(2, attempt));
      }
    }
  }
  throw lastErr || new Error(`Failed to fetch ${url}`);
}

module.exports = { fetchWithRetry, sleep };
