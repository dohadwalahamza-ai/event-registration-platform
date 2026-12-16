import type { VercelRequest, VercelResponse } from '@vercel/node';
import { query } from './db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  // Never cache availability at edge so filled slots disappear immediately
  res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const rawFormId = (
    typeof req.query.formId === 'string'
      ? req.query.formId
      : typeof req.query.slug === 'string'
      ? req.query.slug
      : ''
  ).trim();

  if (!rawFormId) {
    return res.status(400).json({ error: 'Missing formId or slug' });
  }

  try {
    const clean = rawFormId.toLowerCase().replace(/\/+$/, '');
    const core = clean.replace(/^(event-form-|form-)/, '');

    const formRes = await query(
      `SELECT id FROM forms
       WHERE LOWER(id) IN ($1, $2, $3, $4)
          OR LOWER(slug) IN ($1, $2, $3, $4)
       LIMIT 1`,
      [clean, core, `event-form-${core}`, `form-${core}`]
    );

    if (formRes.rows.length === 0) {
      return res.status(200).json({ counts: {} });
    }

    const formId = formRes.rows[0].id;

    const fieldsRes = await query(
      `SELECT field_key, field_type, options
       FROM form_fields
       WHERE form_id = $1 AND options IS NOT NULL`,
      [formId]
    );

    const counts: Record<string, Record<string, number>> = {};

    for (const fld of fieldsRes.rows) {
      const options = Array.isArray(fld.options) ? fld.options : [];
      const hasCapacityOption = options.some(
        (opt: any) => typeof opt?.capacity === 'number' && opt.capacity > 0
      );
      if (!hasCapacityOption) continue;

      counts[fld.field_key] = {};

      for (const opt of options) {
        if (typeof opt?.capacity !== 'number' || opt.capacity <= 0) continue;
        const optValue = String(opt.value ?? opt.label ?? '');
        if (!optValue) continue;

        const cntRes = await query(
          `SELECT COUNT(*)::int AS cnt
           FROM submissions
           WHERE form_id = $1
             AND status != 'cancelled'
             AND (
               submission_data->>$2 = $3
               OR (jsonb_typeof(submission_data->$2) = 'array' AND (submission_data->$2) ? $3)
             )`,
          [formId, fld.field_key, optValue]
        );

        counts[fld.field_key][optValue] = cntRes.rows[0]?.cnt || 0;
      }
    }

    return res.status(200).json({ counts });
  } catch (err: any) {
    console.error('API /api/availability error:', err);
    return res.status(500).json({ error: err.message || 'Internal Server Error' });
  }
}
