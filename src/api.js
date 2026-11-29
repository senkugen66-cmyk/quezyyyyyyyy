// Referral counter and the 4-digit password check.
import { json, randomCode, now } from './util.js';

export async function refApi(ctx, request, url) {
  const s = ctx.store;
  if (request.method === 'GET') {
    const code = url.searchParams.get('code') || '';
    const row = await s.first('SELECT COUNT(*) AS n FROM ref_visits WHERE code = ?', code);
    return json({ count: row ? row.n : 0 });
  }
  let input = {};
  try { input = await request.json(); } catch { return json({ error: 'bad request' }, 400); }
  const visitor = String(input.visitor || '').replace(/[^a-f0-9]/g, '');
  if (visitor.length < 16) return json({ error: 'bad visitor' }, 400);

  if (input.action === 'create') {
    const quiz = await s.first('SELECT id FROM quizzes WHERE slug = ?', String(input.quiz || ''));
    if (!quiz) return json({ error: 'no quiz' }, 404);
    const code = randomCode(8);
    await s.run('INSERT INTO ref_codes (code, quiz_id, owner, created_at) VALUES (?, ?, ?, ?)', code, quiz.id, visitor, now());
    return json({ code });
  }

  if (input.action === 'visit') {
    const code = String(input.code || '').slice(0, 32);
    const row = await s.first('SELECT owner FROM ref_codes WHERE code = ?', code);
    if (!row || row.owner === visitor) return json({ ok: false });
    const ip = await s.ipHash(request);
    // One phone opening the link in many private tabs counts twice at most.
    const same = await s.first('SELECT COUNT(*) AS n FROM ref_visits WHERE code = ? AND ip = ?', code, ip);
    if (same.n >= 2) return json({ ok: false });
    await s.run('INSERT OR IGNORE INTO ref_visits (code, visitor, ip, created_at) VALUES (?, ?, ?, ?)', code, visitor, ip, now());
    return json({ ok: true });
  }
  return json({ error: 'unknown action' }, 400);
}

export async function unlockApi(ctx, request) {
  const s = ctx.store;
  let input = {};
  try { input = await request.json(); } catch { return json({ ok: false }, 400); }
  const ip = 'code:' + (await s.ipHash(request));
  await s.run('DELETE FROM attempts WHERE at < ?', now() - 600);
  const tries = await s.first('SELECT COUNT(*) AS n FROM attempts WHERE ip = ?', ip);
  if (tries.n >= 10) return json({ ok: false, error: 'Too many tries. Wait 10 minutes.' });
  const quiz = await s.first('SELECT unlock_code FROM quizzes WHERE slug = ?', String(input.quiz || ''));
  const code = String(input.code || '').replace(/\D/g, '');
  if (quiz && quiz.unlock_code && quiz.unlock_code === code) return json({ ok: true });
  await s.run('INSERT INTO attempts (ip, at) VALUES (?, ?)', ip, now());
  return json({ ok: false, error: 'Wrong password. Try again.' });
}
