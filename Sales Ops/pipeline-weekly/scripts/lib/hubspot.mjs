const BASE = 'https://api.hubapi.com';

/**
 * @param {string} token Private app access token
 * @param {string} path API path starting with /
 * @param {RequestInit} [init]
 */
export async function hubspotFetch(token, path, init = {}) {
  const url = `${BASE}${path}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...init.headers,
    },
  });
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text };
  }
  if (!res.ok) {
    const msg = body?.message || body?.raw || res.statusText;
    throw new Error(`HubSpot ${res.status} ${path}: ${msg}`);
  }
  return body;
}

/** List all deal pipelines and their stages (for building hubspot-mapping.json). */
export async function listDealPipelines(token) {
  return hubspotFetch(token, '/crm/v3/pipelines/deals');
}

/**
 * Search deals (v3). Caller supplies filterGroups + properties.
 * @param {string} token
 * @param {object} body - { filterGroups, properties, limit?, after? }
 */
export async function searchDeals(token, body) {
  return hubspotFetch(token, '/crm/v3/objects/deals/search', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}
