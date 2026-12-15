/**
 * Source 03 Adapter — Hydro-Meteorological Information System (HMIS)
 * https://hmis.gov.lk/ & https://hmis.gov.lk/apicenter/
 *
 * Access Verification Finding:
 *  - Public web UI is protected by authenticated login + Cloudflare Turnstile verification.
 *  - Direct API access under /apicenter/ requires authorized government bearer credentials.
 *  - Never bypasses authentication or anti-bot protections.
 */

const HMIS_URL = 'https://hmis.gov.lk/';
const HMIS_API_URL = process.env.HMIS_API_URL || 'https://hmis.gov.lk/apicenter/api/v1';

async function fetchHmisTelemetry() {
  const token = process.env.HMIS_API_TOKEN || '';
  if (!token) {
    return {
      sourceId: 'hmis_gov_lk',
      available: false,
      authRequired: true,
      status: 'AUTH_REQUIRED',
      requiredPermission: 'Official API Bearer Token / M2M account from Department of Irrigation HMIS Portal (set env HMIS_API_TOKEN and HMIS_API_URL).',
      records: [],
      checkedAt: new Date().toISOString()
    };
  }

  // Ready integration path once authorized government token is provided
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(`${HMIS_API_URL}/reservoirs`, {
      headers: {
        'Authorization': `Bearer ${token}`,
        'Accept': 'application/json',
        'User-Agent': 'GanThotiyaMonitor/2.0'
      },
      signal: ctrl.signal
    });
    clearTimeout(timer);
    if (res.status === 401 || res.status === 403) {
      return {
        sourceId: 'hmis_gov_lk',
        available: false,
        authRequired: true,
        status: 'AUTH_REJECTED',
        requiredPermission: `HMIS API returned HTTP ${res.status}. Renew authorized government credentials.`,
        records: [],
        checkedAt: new Date().toISOString()
      };
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return {
      sourceId: 'hmis_gov_lk',
      available: true,
      authRequired: false,
      status: 'OK',
      records: Array.isArray(data) ? data : (data.data || []),
      checkedAt: new Date().toISOString()
    };
  } catch (err) {
    clearTimeout(timer);
    return {
      sourceId: 'hmis_gov_lk',
      available: false,
      authRequired: true,
      status: 'ERROR',
      error: err.message,
      records: [],
      checkedAt: new Date().toISOString()
    };
  }
}

module.exports = {
  HMIS_URL,
  fetchHmisTelemetry
};
