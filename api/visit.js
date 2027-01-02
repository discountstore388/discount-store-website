// Counts one page view with the visitor's approximate city (from Vercel). The IP address is not saved.
const URL_ = 'https://xwmounjdjzygzjzxstmd.supabase.co';
const KEY = 'sb_publishable_9n3ZaOfYGbJ_fuOH4tpyuQ_PWghwERk';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const row = { v: String(body.v || ''), m: body.m === true };
    let city = '';
    try { city = decodeURIComponent(req.headers['x-vercel-ip-city'] || ''); } catch (e) {}
    const send = data => fetch(URL_ + '/rest/v1/rpc/ds_visit', {
      method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(data)
    });
    let r = await send({ ...row, c: city });
    if (r.status === 404) r = await send(row); // city SQL not run yet: still count the visit
    return res.status(r.ok ? 204 : 502).end();
  } catch (e) {
    console.error('visit error:', e);
    return res.status(500).end();
  }
}
