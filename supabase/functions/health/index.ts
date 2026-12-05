import { serviceClient } from '../_shared/db.ts';
import { json, requireMethod, serve } from '../_shared/http.ts';

serve(async (req) => {
  requireMethod(req, 'GET');
  const { data, error } = await serviceClient()
    .from('market_feeds')
    .select('key, as_of, updated_at');
  return json(
    { ok: !error, service: 'tlab-os', time: new Date().toISOString(), database: error ? 'error' : 'ok', feeds: data ?? [] },
    error ? 503 : 200,
  );
});
