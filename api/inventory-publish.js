// Inventory app -> Website Pending Queue. Never publishes directly.
const INVENTORY_SUPABASE_URL = 'https://axlqrwtbsqwziyzwwfbn.supabase.co';
const INVENTORY_SUPABASE_ANON_KEY = 'sb_publishable_BWWlazZQI4m7D3LVwdPJcw_wYpXW3BU';
const WEBSITE_SUPABASE_URL = 'https://xwmounjdjzygzjzxstmd.supabase.co';
const ALLOWED_EMAIL = 'ahtishamtariq33@gmail.com';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });

  try {
    const auth = req.headers.authorization || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (!token) return res.status(401).json({ ok: false, error: 'Inventory login required' });

    const userResponse = await fetch(INVENTORY_SUPABASE_URL + '/auth/v1/user', {
      headers: { apikey: INVENTORY_SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token }
    });
    if (!userResponse.ok) return res.status(401).json({ ok: false, error: 'Inventory session invalid. Please sign in again.' });
    const user = await userResponse.json();
    if (String(user.email || '').toLowerCase() !== ALLOWED_EMAIL) {
      return res.status(403).json({ ok: false, error: 'This Inventory account is not authorized to send products to the website.' });
    }

    const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!secret) return res.status(503).json({ ok: false, error: 'Website queue connection is not configured. Admin must add SUPABASE_SERVICE_ROLE_KEY in Vercel.' });

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const p = body.product || body;
    const name = String(p.name || p.product_name || '').trim();
    const sourceId = String(p.id || body.productId || '').trim();
    const price = Number(p.sp ?? p.sale ?? p.price ?? body.website_price);
    const stock = Number(p.stock ?? p.qty ?? 0);
    const category = String(p.category || 'Other').trim() || 'Other';
    if (!name || !sourceId || !Number.isFinite(price) || price < 0) {
      return res.status(400).json({ ok: false, error: 'Product name, ID and valid sale price are required.' });
    }
    if (String(p.unit || 'pcs') !== 'pcs' || !Number.isInteger(stock) || stock < 0) {
      return res.status(400).json({ ok: false, error: 'Only pieces-based products with whole-number stock can be queued.' });
    }

    const image = typeof p.image === 'string' ? p.image : '';
    const row = {
      source_product_id: sourceId,
      product_name: name,
      category,
      website_price: price,
      description: String(p.description || body.description || ''),
      specs: '',
      images: image ? [image] : [],
      payload: { sku: String(p.sku || '') || null, qty: stock, source: 'inventory-app' },
      status: 'pending',
      updated_at: new Date().toISOString()
    };

    const existingResponse = await fetch(
      WEBSITE_SUPABASE_URL + '/rest/v1/ds_publish_queue?select=id,status&source_product_id=eq.' + encodeURIComponent(sourceId) + '&status=eq.pending',
      { headers: { apikey: secret, Authorization: 'Bearer ' + secret } }
    );
    if (!existingResponse.ok) throw new Error('Could not check the existing queue item (' + existingResponse.status + ').');
    const existing = await existingResponse.json();
    let saved;
    if (Array.isArray(existing) && existing.length) {
      const update = await fetch(WEBSITE_SUPABASE_URL + '/rest/v1/ds_publish_queue?id=eq.' + encodeURIComponent(existing[0].id), {
        method: 'PATCH',
        headers: { apikey: secret, Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify(row)
      });
      if (!update.ok) throw new Error('Queue update failed (' + update.status + ').');
      saved = (await update.json())[0];
    } else {
      const insert = await fetch(WEBSITE_SUPABASE_URL + '/rest/v1/ds_publish_queue', {
        method: 'POST',
        headers: { apikey: secret, Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify(row)
      });
      if (!insert.ok) throw new Error('Queue insert failed (' + insert.status + ').');
      saved = (await insert.json())[0];
    }
    return res.status(200).json({ ok: true, queued: true, queueId: saved?.id || null, status: 'pending' });
  } catch (error) {
    console.error('inventory-publish queue error:', error);
    return res.status(500).json({ ok: false, error: error.message || 'Queue request failed' });
  }
}