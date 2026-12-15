/**
 * Source 04 & National Tank Data Bank (NTDB) Adapter
 *  - Department of Agrarian Development (https://www.agrarian.lk/)
 *  - Ministry of Agriculture, Livestock, Land and Irrigation NTDB readiness adapter
 *
 * Verification Finding:
 *  - https://www.agrarian.lk/ is reachable (HTTP 200) for general farmer info and has /login.php,
 *    with no public unauthenticated minor-tank REST/CSV dataset.
 *  - National Tank Data Bank (NTDB) has not yet exposed a public machine-readable API endpoint.
 *  - Minor/Village tank inventory is sourced cleanly from verified NSDI MapServer Layer 11 &
 *    Irrigation Department Pooling Tanks until DAD/NTDB public APIs are authorized/published.
 */

async function fetchAgrarianAndNtdbStatus() {
  const ntdbApiUrl = process.env.NTDB_API_URL || '';
  const ntdbToken = process.env.NTDB_API_TOKEN || '';

  if (ntdbApiUrl && ntdbToken) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 15000);
      const res = await fetch(ntdbApiUrl, {
        headers: { Authorization: `Bearer ${ntdbToken}`, Accept: 'application/json' },
        signal: ctrl.signal
      });
      clearTimeout(t);
      if (res.ok) {
        const json = await res.json();
        return {
          sourceId: 'ntdb_dad',
          available: true,
          status: 'OK',
          records: Array.isArray(json) ? json : (json.data || []),
          checkedAt: new Date().toISOString()
        };
      }
    } catch (e) {}
  }

  return {
    sourceId: 'agrarian_ntdb',
    available: false,
    authRequired: true,
    status: 'AWAITING_PUBLIC_API',
    requiredPermission: 'Official DAD / Ministry of Agriculture National Tank Data Bank (NTDB) API access (configure NTDB_API_URL & NTDB_API_TOKEN when authorized). Currently using verified NSDI Layer 11 & Irrigation Pooling Tanks inventory.',
    records: [],
    checkedAt: new Date().toISOString()
  };
}

module.exports = { fetchAgrarianAndNtdbStatus };
