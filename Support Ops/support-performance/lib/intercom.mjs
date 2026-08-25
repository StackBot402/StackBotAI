const BASE = 'https://api.intercom.io';

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function intercomRequest(token, method, pathname, { body, version = '2.14' } = {}) {
  let lastErr;
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(`${BASE}${pathname}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'Intercom-Version': version,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 429) {
      const wait = Number(res.headers.get('Retry-After') || 2 ** attempt);
      await sleep(wait * 1000);
      continue;
    }
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { raw: text };
    }
    if (!res.ok) {
      throw new Error(`Intercom ${method} ${pathname} -> HTTP ${res.status}: ${text.slice(0, 500)}`);
    }
    return json;
  }
  throw lastErr || new Error('Intercom request failed');
}

export async function listCalls(token, { onPage } = {}) {
  const calls = [];
  let startingAfter = null;
  for (let page = 0; page < 200; page++) {
    const qs = new URLSearchParams({ per_page: '25' });
    if (startingAfter) qs.set('starting_after', startingAfter);
    const json = await intercomRequest(token, 'GET', `/calls?${qs}`);
    const batch = json?.data || json?.calls || [];
    calls.push(...batch);
    if (onPage) onPage(batch, calls.length);
    const next = json?.pages?.next?.starting_after;
    if (!next || !batch.length) break;
    startingAfter = next;
  }
  return calls;
}

export async function searchConversations(token, query, { perPage = 150 } = {}) {
  const conversations = [];
  let startingAfter = null;
  for (let page = 0; page < 200; page++) {
    const json = await intercomRequest(token, 'POST', '/conversations/search', {
      body: {
        query,
        pagination: {
          per_page: perPage,
          ...(startingAfter ? { starting_after: startingAfter } : {}),
        },
      },
    });
    const batch = json?.conversations || [];
    conversations.push(...batch);
    const next = json?.pages?.next?.starting_after;
    if (!next || !batch.length) break;
    startingAfter = next;
  }
  return conversations;
}

export function createdAtQuery(startUnix, endExclusiveUnix) {
  return {
    operator: 'AND',
    value: [
      { field: 'created_at', operator: '>', value: startUnix - 1 },
      { field: 'created_at', operator: '<', value: endExclusiveUnix },
    ],
  };
}

export function ratingRepliedQuery(startUnix, endExclusiveUnix) {
  return {
    operator: 'AND',
    value: [
      { field: 'conversation_rating.replied_at', operator: '>', value: startUnix - 1 },
      { field: 'conversation_rating.replied_at', operator: '<', value: endExclusiveUnix },
    ],
  };
}
