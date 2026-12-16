import type { VercelRequest, VercelResponse } from '@vercel/node';
import { query, withTransaction } from './db.js';

function isValidImageProof(val: unknown): boolean {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  // Reject SVG data URLs to prevent XSS scripts embedded inside SVG
  if (trimmed.startsWith('data:image/svg')) return false;
  if (trimmed.startsWith('data:image/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    if (req.method === 'GET') {
      const formId = (
        typeof req.query.formId === 'string'
          ? req.query.formId
          : typeof req.query.form_id === 'string'
          ? req.query.form_id
          : ''
      ).trim();

      const limit = Math.min(parseInt(req.query.limit as string) || 100, 500);
      const offset = parseInt(req.query.offset as string) || 0;

      // Project only necessary columns to minimize bandwidth and memory
      const SUBMISSION_COLUMNS = `
        id, form_id, form_version, applicant_name, applicant_email,
        submission_data, submitted_at, status, admin_notes, updated_at
      `;

      if (formId) {
        // Leverages idx_submissions_form_date for sub-millisecond paginated scan
        const result = await query(
          `SELECT ${SUBMISSION_COLUMNS} FROM submissions 
           WHERE form_id = $1 
           ORDER BY submitted_at DESC 
           LIMIT $2 OFFSET $3`,
          [formId, limit, offset]
        );
        res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
        return res.status(200).json({ submissions: result.rows });
      }

      const result = await query(
        `SELECT ${SUBMISSION_COLUMNS} FROM submissions 
         ORDER BY submitted_at DESC 
         LIMIT $1 OFFSET $2`,
        [limit, offset]
      );
      res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
      return res.status(200).json({ submissions: result.rows });
    }

    if (req.method === 'POST') {
      const sub = req.body;
      if (!sub || !sub.form_id) {
        return res.status(400).json({ error: 'Missing form_id or submission payload' });
      }

      const id = sub.id || `sub-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const submissionData: Record<string, any> = { ...(sub.submission_data || {}) };

      // Safety guard against database bloat: allow up to 250 KB (covers compressed ID photo + payment screenshot)
      const payloadString = JSON.stringify(submissionData);
      if (payloadString.length > 250 * 1024) {
        return res.status(413).json({
          error: 'Submission payload exceeds maximum size limit (250 KB). Please ensure uploaded photos are optimized.',
        });
      }

      try {
        const createdSubmission = await withTransaction(async (client) => {
          // 1. Acquire per-form advisory lock to prevent concurrent race conditions on slot capacity & duplicate UTRs
          await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [sub.form_id]);

          // 2. Load authoritative form config from Postgres
          const formRes = await client.query(
            `SELECT id, status, registration_deadline, theme_config FROM forms WHERE id = $1 LIMIT 1`,
            [sub.form_id]
          );

          if (formRes.rows.length > 0) {
            const formRow = formRes.rows[0];

            if (formRow.status === 'closed') {
              const err: any = new Error('Registration is closed for this event.');
              err.statusCode = 403;
              err.code = 'FORM_CLOSED';
              throw err;
            }
            if (formRow.status !== 'published') {
              const err: any = new Error('This form is currently offline.');
              err.statusCode = 403;
              err.code = 'FORM_OFFLINE';
              throw err;
            }
            if (formRow.registration_deadline && new Date(formRow.registration_deadline).getTime() < Date.now()) {
              const err: any = new Error('The registration deadline for this event has passed.');
              err.statusCode = 403;
              err.code = 'DEADLINE_PASSED';
              throw err;
            }

            // 3. Enforce per-option / timing-slot capacities atomically
            const fieldsRes = await client.query(
              `SELECT field_key, label, options FROM form_fields WHERE form_id = $1 AND options IS NOT NULL`,
              [formRow.id]
            );

            for (const fld of fieldsRes.rows) {
              const opts = Array.isArray(fld.options) ? fld.options : [];
              const rawAnswer = submissionData[fld.field_key];
              if (rawAnswer === undefined || rawAnswer === null || rawAnswer === '') continue;

              const selectedValues: string[] = Array.isArray(rawAnswer)
                ? rawAnswer.map((v) => String(v))
                : [String(rawAnswer)];

              for (const selVal of selectedValues) {
                const matchedOpt = opts.find(
                  (o: any) =>
                    typeof o?.capacity === 'number' &&
                    o.capacity > 0 &&
                    (String(o.value ?? '') === selVal || String(o.label ?? '') === selVal)
                );

                if (matchedOpt) {
                  const optVal = String(matchedOpt.value ?? matchedOpt.label);
                  const cntRes = await client.query(
                    `SELECT COUNT(*)::int AS cnt
                     FROM submissions
                     WHERE form_id = $1
                       AND id != $4
                       AND status != 'cancelled'
                       AND (
                         submission_data->>$2 = $3
                         OR (jsonb_typeof(submission_data->$2) = 'array' AND (submission_data->$2) ? $3)
                       )`,
                    [formRow.id, fld.field_key, optVal, id]
                  );

                  const usedCount = cntRes.rows[0]?.cnt || 0;
                  if (usedCount >= matchedOpt.capacity) {
                    const err: any = new Error(
                      `Sorry, "${matchedOpt.label || optVal}" for ${fld.label || fld.field_key} has reached its maximum capacity (${matchedOpt.capacity}). Please choose another available option.`
                    );
                    err.statusCode = 409;
                    err.code = 'SLOT_FULL';
                    err.fieldKey = fld.field_key;
                    err.optionValue = optVal;
                    throw err;
                  }
                }
              }
            }

            // 4. Enforce Payment Gate if enabled on this form
            const themeCfg = typeof formRow.theme_config === 'string'
              ? JSON.parse(formRow.theme_config || '{}')
              : (formRow.theme_config || {});
            const paymentCfg = themeCfg?.payment;

            if (paymentCfg?.enabled) {
              const txnId = typeof submissionData._payment_txn_id === 'string'
                ? submissionData._payment_txn_id.trim()
                : '';

              if (paymentCfg.requireTransactionId !== false) {
                if (txnId.length < 6 || !/^[a-zA-Z0-9._\-\/]+$/.test(txnId)) {
                  const err: any = new Error('Please enter a valid Payment Transaction / UTR Reference ID (at least 6 characters).');
                  err.statusCode = 400;
                  err.code = 'PAYMENT_TXN_REQUIRED';
                  throw err;
                }

                if (paymentCfg.preventDuplicateTxnId !== false) {
                  const dupRes = await client.query(
                    `SELECT id FROM submissions
                     WHERE form_id = $1
                       AND id != $3
                       AND status != 'cancelled'
                       AND LOWER(submission_data->>'_payment_txn_id') = LOWER($2)
                     LIMIT 1`,
                    [formRow.id, txnId, id]
                  );
                  if (dupRes.rows.length > 0) {
                    const err: any = new Error('This Transaction / UTR ID has already been used for an existing registration.');
                    err.statusCode = 409;
                    err.code = 'DUPLICATE_TXN_ID';
                    throw err;
                  }
                }
              }

              if (paymentCfg.requireScreenshot) {
                if (!isValidImageProof(submissionData._payment_screenshot)) {
                  const err: any = new Error('Please upload a valid payment screenshot before submitting.');
                  err.statusCode = 400;
                  err.code = 'PAYMENT_SCREENSHOT_REQUIRED';
                  throw err;
                }
              }

              // Stamp authoritative amount & status on server (prevent client price/status spoofing)
              if (txnId) submissionData._payment_txn_id = txnId;
              submissionData._payment_amount = Number(paymentCfg.amount) || 0;
              submissionData._payment_currency = paymentCfg.currency || 'INR';
              submissionData._payment_method = paymentCfg.method || 'upi_qr';
              submissionData._payment_status = 'pending_verification';
            }
          }

          // 5. Insert / upsert verified submission
          const result = await client.query(
            `INSERT INTO submissions (
              id, form_id, form_version, submission_data, submitted_at,
              status, applicant_name, applicant_email, admin_notes, updated_at
            ) VALUES (
              $1, $2, $3, $4, COALESCE($5, NOW()), $6, $7, $8, $9, NOW()
            )
            ON CONFLICT (id) DO UPDATE SET
              submission_data = EXCLUDED.submission_data,
              status = EXCLUDED.status,
              applicant_name = EXCLUDED.applicant_name,
              applicant_email = EXCLUDED.applicant_email,
              updated_at = NOW()
            RETURNING id, form_id, status, submitted_at, applicant_name, applicant_email`,
            [
              id,
              sub.form_id,
              sub.form_version || 1,
              JSON.stringify(submissionData),
              sub.submitted_at || null,
              sub.status || 'confirmed',
              sub.applicant_name || null,
              sub.applicant_email || null,
              sub.admin_notes || null,
            ]
          );

          return result.rows[0];
        });

        return res.status(200).json({ success: true, submission: createdSubmission });
      } catch (txErr: any) {
        if (txErr?.statusCode) {
          return res.status(txErr.statusCode).json({
            error: txErr.message,
            code: txErr.code,
            fieldKey: txErr.fieldKey,
            optionValue: txErr.optionValue,
          });
        }
        throw txErr;
      }
    }

    if (req.method === 'PATCH') {
      const { id, status, admin_notes, payment_status } = req.body;
      if (!id) return res.status(400).json({ error: 'Missing submission id' });

      if (status !== undefined) {
        await query(`UPDATE submissions SET status = $1, updated_at = NOW() WHERE id = $2`, [status, id]);
      }
      if (admin_notes !== undefined) {
        await query(`UPDATE submissions SET admin_notes = $1, updated_at = NOW() WHERE id = $2`, [admin_notes, id]);
      }
      if (payment_status !== undefined && ['pending_verification', 'verified', 'rejected'].includes(payment_status)) {
        await query(
          `UPDATE submissions
           SET submission_data = jsonb_set(COALESCE(submission_data, '{}'::jsonb), '{_payment_status}', to_jsonb($1::text), true),
               updated_at = NOW()
           WHERE id = $2`,
          [payment_status, id]
        );
      }

      return res.status(200).json({ success: true, id });
    }

    if (req.method === 'DELETE') {
      const id = req.query.id as string;
      if (!id) return res.status(400).json({ error: 'Missing submission id' });

      await query(`DELETE FROM submissions WHERE id = $1`, [id]);
      return res.status(200).json({ success: true, id });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err: any) {
    console.error('API /api/submissions error:', err);
    return res.status(500).json({ error: err.message || 'Internal Server Error' });
  }
}
