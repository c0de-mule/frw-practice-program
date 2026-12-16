// Practice Program completion → ActiveCampaign.
// The Program POSTs here (server-side) when a user's third tier flips to done,
// so the AC credentials never touch the browser. It syncs the contact and
// applies the "program-completed" tag, which Amber's segment/automation can mail on.
//
// Reuses the same Vercel environment variables as /api/subscribe:
//   AC_API_URL   e.g. https://edenmethod.api-us1.com   (ActiveCampaign → Settings → Developer)
//   AC_API_KEY   the API key from that same page
//
// Applying a tag that a contact already has is a no-op in ActiveCampaign, so a
// repeat call is harmless; the client also guards against re-firing.

const TAG = 'program-completed';

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });

  const base = (process.env.AC_API_URL || '').replace(/\/+$/, '');
  const key = process.env.AC_API_KEY;

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
  body = body || {};
  const email = String(body.email || '').trim().toLowerCase();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'invalid_email' });
  }
  // Not wired to AC yet (env vars unset): report it rather than erroring loudly.
  if (!base || !key) return res.status(503).json({ error: 'not_configured' });

  const headers = { 'Api-Token': key, 'Content-Type': 'application/json' };
  try {
    const cRes = await fetch(base + '/api/3/contact/sync', {
      method: 'POST', headers,
      body: JSON.stringify({ contact: { email } }),
    });
    const cData = await cRes.json().catch(() => ({}));
    const contactId = cData && cData.contact && cData.contact.id;
    if (!contactId) return res.status(502).json({ error: 'contact_sync_failed' });

    const tagId = await findOrCreateTag(base, headers, TAG);
    if (tagId) await applyTag(base, headers, contactId, tagId);

    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(502).json({ error: 'activecampaign_error' });
  }
};

async function findOrCreateTag(base, headers, name) {
  const s = await fetch(base + '/api/3/tags?limit=100&search=' + encodeURIComponent(name), { headers });
  const sd = await s.json().catch(() => ({}));
  const hit = (sd.tags || []).find((t) => t.tag === name);
  if (hit) return hit.id;
  const c = await fetch(base + '/api/3/tags', {
    method: 'POST', headers,
    body: JSON.stringify({ tag: { tag: name, tagType: 'contact', description: '' } }),
  });
  const cd = await c.json().catch(() => ({}));
  return cd && cd.tag && cd.tag.id;
}

function applyTag(base, headers, contactId, tagId) {
  return fetch(base + '/api/3/contactTags', {
    method: 'POST', headers,
    body: JSON.stringify({ contactTag: { contact: contactId, tag: tagId } }),
  });
}
