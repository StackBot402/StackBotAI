/**
 * HubSpot CRM v3 client helpers.
 * Requires HUBSPOT_ACCESS_TOKEN env var (from a Private App with crm.objects.deals.read).
 */

const BASE = 'https://api.hubapi.com';

/** @param {string} token */
async function hsFetch(token, path, init = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let body;
  try { body = text ? JSON.parse(text) : null; } catch { body = { raw: text }; }
  if (!res.ok) {
    const msg = body?.message || body?.raw || res.statusText;
    throw new Error(`HubSpot ${res.status} ${path}: ${msg}`);
  }
  return body;
}

/**
 * Search deals with auto-pagination. Returns all matching results.
 * @param {string} token
 * @param {{ filterGroups: any[], properties: string[], limit?: number, sorts?: any[] }} bodyArgs
 */
export async function searchDealsAll(token, bodyArgs) {
  const properties = bodyArgs.properties || ['dealname', 'dealstage', 'pipeline', 'amount', 'closedate'];
  const out = [];
  let after = undefined;
  while (true) {
    const body = {
      filterGroups: bodyArgs.filterGroups,
      properties,
      limit: bodyArgs.limit || 100,
      sorts: bodyArgs.sorts || [{ propertyName: 'hs_object_id', direction: 'ASCENDING' }],
      ...(after ? { after } : {}),
    };
    const page = await hsFetch(token, '/crm/v3/objects/deals/search', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    out.push(...(page.results || []));
    after = page.paging?.next?.after;
    if (!after) break;
  }
  return out;
}

/**
 * Convenience: deals in a pipeline filtered by stage list + a date-range property.
 * `stages` may be omitted to include all stages.
 *
 * @param {string} token
 * @param {object} args
 * @param {string} args.pipelineId
 * @param {string[]} [args.stages]
 * @param {{ property: string, gte?: Date, lte?: Date }} [args.dateFilter]
 * @param {string[]} args.properties
 */
export async function dealsInPipeline(token, { pipelineId, stages, dateFilter, properties }) {
  const filters = [
    { propertyName: 'pipeline', operator: 'EQ', value: pipelineId },
  ];
  if (stages && stages.length) {
    filters.push({ propertyName: 'dealstage', operator: 'IN', values: stages });
  }
  if (dateFilter) {
    if (dateFilter.gte) filters.push({ propertyName: dateFilter.property, operator: 'GTE', value: String(dateFilter.gte.getTime()) });
    if (dateFilter.lte) filters.push({ propertyName: dateFilter.property, operator: 'LTE', value: String(dateFilter.lte.getTime()) });
  }
  return searchDealsAll(token, {
    filterGroups: [{ filters }],
    properties,
  });
}

/** Parse a HubSpot property value to number, returning 0 for missing/blank/NaN. */
export function num(v) {
  if (v == null || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}
