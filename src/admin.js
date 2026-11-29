// The creator panel: log in, list quizzes, edit a quiz, site & SEO settings.
import { h, html, redirect, LETTERS, slugify, quizData, cleanUrl, now, randomHex, wordCount, getCookie } from './util.js';
import { sampleQuiz } from './sample.js';

const COOKIE = 'qz_admin';
const DAYS = 30;

// ---------- Password + session ----------
async function hashPassword(password, saltHex) {
  const salt = saltHex || randomHex(16);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 20000 }, key, 256);
  return salt + ':' + [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function checkPassword(password, stored) {
  const [salt] = String(stored).split(':');
  if (!salt) return false;
  return (await hashPassword(password, salt)) === stored;
}

async function sign(store, value) {
  const secret = await store.secret('session_secret');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function isAdmin(store, request) {
  const c = getCookie(request, COOKIE);
  const [exp, sig] = c.split('.');
  if (!exp || !sig || Number(exp) < now()) return false;
  // Changing the password logs out every old session: the hash is part of what's signed.
  return sig === (await sign(store, exp + (await store.get('admin_hash'))));
}

async function sessionCookie(store) {
  const exp = String(now() + DAYS * 86400);
  const sig = await sign(store, exp + (await store.get('admin_hash')));
  return `${COOKIE}=${exp}.${sig}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${DAYS * 86400}`;
}

function withFlash(location, msg) {
  return redirect(location, { 'Set-Cookie': `qz_flash=${encodeURIComponent(msg)}; Path=/admin; Max-Age=30; SameSite=Lax` });
}

function readFlash(request) {
  return getCookie(request, 'qz_flash');
}
const clearFlash = { 'Set-Cookie': 'qz_flash=; Path=/admin; Max-Age=0' };

// ---------- Images ----------
const MAGIC = [
  ['image/jpeg', 'jpg', [0xff, 0xd8, 0xff]],
  ['image/png', 'png', [0x89, 0x50, 0x4e, 0x47]],
  ['image/gif', 'gif', [0x47, 0x49, 0x46]],
  ['image/webp', 'webp', [0x52, 0x49, 0x46, 0x46]],
];

async function saveImage(store, file) {
  if (!file || typeof file === 'string' || !file.size) return '';
  if (file.size > 1900 * 1024) throw new Error('That image is too big (max about 1.9 MB). The panel shrinks photos automatically, so try choosing it again, or use a smaller one.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = MAGIC.find(([, , sig]) => sig.every((b, i) => bytes[i] === b));
  if (!type) throw new Error('Only JPG, PNG, WEBP or GIF images work.');
  const key = randomHex(8) + '.' + type[1];
  await store.run('INSERT INTO images (key, type, data, created_at) VALUES (?, ?, ?, ?)', key, type[0], bytes, now());
  return '/img/' + key;
}

// ---------- SEO checks (same rules as the live checker in the editor) ----------
export function seoChecks(q) {
  const d = quizData(q);
  const title = q.seo_title || q.title;
  const desc = q.seo_desc || '';
  const words = wordCount(q.intro);
  let imgs = 0, alts = 0;
  if (q.cover) { imgs++; if (String(q.cover_alt).trim()) alts++; }
  for (const r of Object.values(d.results)) if (r && r.image) { imgs++; if (String(r.alt || '').trim()) alts++; }
  return [
    [title.length >= 30 && title.length <= 60, `Google title is 30 to 60 characters (now ${title.length})`],
    [desc.length >= 110 && desc.length <= 160, `Google description is 110 to 160 characters (now ${desc.length})`],
    [words >= 80, `Intro text has at least 80 words (now ${words})`],
    [!!q.cover, 'Has a cover image'],
    [imgs === alts, `Every image has alt text (${alts} of ${imgs})`],
    [q.slug.length <= 60 && (q.slug.match(/-/g) || []).length >= 2, 'Page link is short and has words in it'],
    [d.questions.length >= 5, `Has at least 5 questions (now ${d.questions.length})`],
  ];
}
export const seoScore = (q) => { const c = seoChecks(q); return Math.round(c.filter((x) => x[0]).length / c.length * 100); };

// ---------- Page frame ----------
async function frame(ctx, title, content, opts = {}) {
  const siteName = await ctx.store.get('site_name', 'quizzy');
  const nav = opts.loggedIn === false ? '' : `<nav class="nav" aria-label="Creator panel">
  <a class="brand" href="/admin">${h(siteName)} <span>creator</span></a>
  <div class="nav-links">
    <a href="/admin">Quizzes</a><a href="/admin/edit">New quiz</a><a href="/admin/settings">Site &amp; SEO</a>
    <a href="/" target="_blank" rel="noopener">View site</a><a href="/admin/logout">Log out</a>
  </div>
</nav>`;
  const flash = opts.flash ? `<p class="flash">${h(opts.flash)}</p>` : '';
  const errors = (opts.errors || []).map((e) => `<p class="error">${h(e)}</p>`).join('');
  return html(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${h(title)} · creator panel</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/admin/admin.css?v=2"></head>
<body>${nav}<main class="wrap">${flash}${errors}${content}</main><script src="/admin/admin.js?v=2" defer></script></body></html>`,
  opts.status || 200, { 'Cache-Control': 'no-store', ...(opts.flash ? clearFlash : {}), ...(opts.headers || {}) });
}

// ---------- Router ----------
export async function adminRoute(ctx, request, url) {
  const s = ctx.store;
  const path = url.pathname.replace(/\/+$/, '') || '/admin';

  if (request.method === 'POST') {
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) return new Response('Bad origin', { status: 403 });
  }

  if (!(await s.get('admin_hash'))) return setup(ctx, request);
  if (path === '/admin/logout') return redirect('/admin', { 'Set-Cookie': `${COOKIE}=; Path=/; Max-Age=0` });
  if (!ctx.isAdmin) return login(ctx, request);

  if (path === '/admin') return list(ctx, request);
  if (path === '/admin/edit') return edit(ctx, request, url);
  if (path === '/admin/settings') return settings(ctx, request);
  return redirect('/admin');
}

async function setup(ctx, request) {
  const s = ctx.store;
  const errors = [];
  if (request.method === 'POST') {
    const f = await request.formData();
    const p = String(f.get('password') || '');
    if (p.length < 8) errors.push('Use at least 8 characters.');
    else if (p !== f.get('password2')) errors.push("The two passwords don't match.");
    else {
      await s.set('admin_hash', await hashPassword(p));
      const name = String(f.get('site_name') || '').trim();
      if (name) await s.set('site_name', name);
      return redirect('/admin', { 'Set-Cookie': await sessionCookie(s) });
    }
  }
  return frame(ctx, 'Set up', `<section class="card narrow">
    <h1>Welcome. Let's set up your creator panel.</h1>
    <p class="muted">Pick the password you'll use to log in here. Only you should know it.</p>
    <form method="post" class="stack">
      <label>Site name (your brand)<input name="site_name" value="${h(await s.get('site_name', 'quizzy'))}" required></label>
      <label>Password<input type="password" name="password" minlength="8" required autocomplete="new-password"></label>
      <label>Password again<input type="password" name="password2" minlength="8" required autocomplete="new-password"></label>
      <button class="btn">Create my panel</button>
    </form></section>`, { loggedIn: false, errors });
}

async function login(ctx, request) {
  const s = ctx.store;
  const errors = [];
  if (request.method === 'POST') {
    const f = await request.formData();
    const ip = 'admin:' + (await s.ipHash(request));
    await s.run('DELETE FROM attempts WHERE at < ?', now() - 900);
    const tries = await s.first('SELECT COUNT(*) AS n FROM attempts WHERE ip = ?', ip);
    if (tries.n >= 8) errors.push('Too many tries. Wait 15 minutes.');
    else if (await checkPassword(String(f.get('password') || ''), await s.get('admin_hash'))) {
      return redirect('/admin', { 'Set-Cookie': await sessionCookie(s) });
    } else {
      await s.run('INSERT INTO attempts (ip, at) VALUES (?, ?)', ip, now());
      errors.push('Wrong password.');
    }
  }
  return frame(ctx, 'Log in', `<section class="card narrow"><h1>Creator panel</h1>
    <form method="post" class="stack">
      <label>Password<input type="password" name="password" required autofocus autocomplete="current-password"></label>
      <button class="btn">Log in</button>
    </form></section>`, { loggedIn: false, errors });
}

async function list(ctx, request) {
  const s = ctx.store;
  if (request.method === 'POST') {
    const f = await request.formData();
    const id = Number(f.get('id') || 0);
    const act = f.get('act');
    if (act === 'sample') {
      const newId = await sampleQuiz(s);
      return withFlash('/admin/edit?id=' + newId, 'Sample quiz added as a draft. Its password is 1234.');
    }
    if (act === 'delete') { await s.run('DELETE FROM quizzes WHERE id = ?', id); return withFlash('/admin', 'Quiz deleted.'); }
    if (act === 'toggle') { await s.run('UPDATE quizzes SET published = 1 - published, updated_at = ? WHERE id = ?', now(), id); return withFlash('/admin', 'Saved.'); }
    if (act === 'duplicate') {
      const q = await s.first('SELECT * FROM quizzes WHERE id = ?', id);
      if (q) {
        delete q.id;
        q.slug = `${q.slug}-copy-${randomHex(2)}`;
        q.title += ' (copy)';
        q.published = 0;
        q.created_at = q.updated_at = now();
        const cols = Object.keys(q);
        await s.run(`INSERT INTO quizzes (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, ...Object.values(q));
        return withFlash('/admin', 'Copy made. It starts as a draft.');
      }
    }
    return redirect('/admin');
  }

  const quizzes = await s.all('SELECT * FROM quizzes ORDER BY created_at DESC');
  const rows = quizzes.map((q) => {
    const score = seoScore(q);
    const idf = `<input type="hidden" name="id" value="${q.id}">`;
    return `<article class="card quiz-row">
      <div class="qr-thumb">${q.cover ? `<img src="${h(q.cover)}" alt="">` : ''}</div>
      <div class="qr-main">
        <h2><a href="/admin/edit?id=${q.id}">${h(q.title)}</a></h2>
        <p class="muted small">/quiz/${h(q.slug)} · ${quizData(q).questions.length} questions</p>
        <div class="badges">
          <span class="badge ${q.published ? 'b-green' : 'b-gray'}">${q.published ? 'Live' : 'Draft'}</span>
          <span class="badge ${score >= 85 ? 'b-green' : score >= 55 ? 'b-amber' : 'b-red'}">SEO ${score}%</span>
          ${q.featured ? '<span class="badge b-blue">On the deck</span>' : ''}
        </div>
      </div>
      <div class="qr-actions">
        <a class="btn-sm" href="/admin/edit?id=${q.id}">Edit</a>
        <a class="btn-sm" href="/quiz/${h(q.slug)}" target="_blank" rel="noopener">View</a>
        <form method="post">${idf}<button class="btn-sm" name="act" value="toggle">${q.published ? 'Unpublish' : 'Publish'}</button></form>
        <form method="post">${idf}<button class="btn-sm" name="act" value="duplicate">Duplicate</button></form>
        <form method="post" data-confirm="Delete this quiz for good?">${idf}<button class="btn-sm danger" name="act" value="delete">Delete</button></form>
      </div>
    </article>`;
  }).join('');
  const empty = quizzes.length ? '' : `<section class="card"><p>No quizzes yet. Make your first one, or add a sample quiz to see how it all works.</p>
    <form method="post"><button class="btn-sm" name="act" value="sample">Add a sample quiz</button></form></section>`;
  return frame(ctx, 'Quizzes', `<div class="row-between"><h1>Your quizzes</h1><a class="btn" href="/admin/edit">+ New quiz</a></div>
    ${empty}<div class="quiz-list">${rows}</div>`, { flash: readFlash(request) });
}

const BLANK = {
  id: 0, slug: '', title: '', category: '', cover: '', cover_alt: '', intro: '', seo_title: '', seo_desc: '',
  timer_minutes: 120, ref_needed: 6, skip_url: '', pass_url: '', unlock_code: '', tiebreak: 'first', published: 0, featured: 0, data: '{}',
};
const FIELDS = ['slug', 'title', 'category', 'cover', 'cover_alt', 'intro', 'seo_title', 'seo_desc', 'timer_minutes', 'ref_needed',
  'skip_url', 'pass_url', 'unlock_code', 'tiebreak', 'published', 'featured', 'data'];

async function edit(ctx, request, url) {
  const s = ctx.store;
  const errors = [];
  let id = Number(url.searchParams.get('id') || 0);
  let q = { ...BLANK };
  if (id) {
    const found = await s.first('SELECT * FROM quizzes WHERE id = ?', id);
    if (!found) return redirect('/admin');
    q = found;
  }
  let d = quizData(q);
  let optCount = Number(d.option_count || 4);

  if (request.method === 'POST') {
    const f = await request.formData();
    const str = (k) => String(f.get(k) ?? '').trim();
    optCount = Math.max(2, Math.min(6, Number(f.get('option_count') || 4)));
    const letters = LETTERS.slice(0, optCount);

    q.title = str('title');
    q.category = str('category');
    q.cover_alt = str('cover_alt');
    q.intro = str('intro');
    q.seo_title = str('seo_title');
    q.seo_desc = str('seo_desc');
    q.slug = slugify(str('slug') || q.title);
    q.timer_minutes = Math.max(0, Number(f.get('timer_minutes') || 0));
    q.ref_needed = Math.max(0, Math.min(50, Number(f.get('ref_needed') || 0)));
    q.skip_url = cleanUrl(str('skip_url'));
    q.pass_url = cleanUrl(str('pass_url'));
    const code = str('unlock_code').replace(/\D/g, '');
    q.unlock_code = code.length === 4 ? code : '';
    if (code && code.length !== 4) errors.push('The password has to be exactly 4 digits.');
    q.tiebreak = letters.includes(str('tiebreak')) ? str('tiebreak') : 'first';
    q.published = f.get('published') ? 1 : 0;
    q.featured = f.get('featured') ? 1 : 0;
    if (!q.title) errors.push('Give the quiz a title.');
    if (str('skip_url') && !q.skip_url) errors.push('The "Skip the time" link doesn\'t look like a web address.');
    if (str('pass_url') && !q.pass_url) errors.push('The "Get the password" link doesn\'t look like a web address.');

    const clash = await s.first('SELECT id FROM quizzes WHERE slug = ? AND id != ?', q.slug, q.id || 0);
    if (clash) { errors.push(`Another quiz already used the page link "${q.slug}", so a few letters were added to the end.`); q.slug += '-' + randomHex(2); }

    const results = {};
    try {
      if (f.get('cover_remove')) q.cover = '';
      const cover = await saveImage(s, f.get('cover'));
      if (cover) q.cover = cover;
      for (const L of letters) {
        const old = d.results[L] || {};
        let img = f.get(`results[${L}][image_remove]`) ? '' : (old.image || '');
        const up = await saveImage(s, f.get(`results[${L}][image]`));
        if (up) img = up;
        results[L] = {
          name: str(`results[${L}][name]`), desc: str(`results[${L}][desc]`), image: img, alt: str(`results[${L}][alt]`),
        };
      }
    } catch (e) {
      errors.push(e.message);
      for (const L of letters) results[L] = { ...(d.results[L] || {}), name: str(`results[${L}][name]`), desc: str(`results[${L}][desc]`), alt: str(`results[${L}][alt]`) };
    }

    // Questions arrive as q[<row>][text] and q[<row>][o][<n>], in page order.
    const rows = [];
    const seen = new Map();
    for (const [k, v] of f.entries()) {
      const m = k.match(/^q\[([^\]]+)\]\[(text|o)\](?:\[(\d+)\])?$/);
      if (!m) continue;
      if (!seen.has(m[1])) { seen.set(m[1], { q: '', options: [] }); rows.push(seen.get(m[1])); }
      const row = seen.get(m[1]);
      if (m[2] === 'text') row.q = String(v).trim();
      else row.options[Number(m[3])] = String(v).trim();
    }
    const questions = rows
      .map((r) => ({ q: r.q, options: Array.from({ length: optCount }, (_, i) => r.options[i] || '') }))
      .filter((r) => r.q || r.options.some(Boolean));

    q.data = JSON.stringify({ questions, results, option_count: optCount });
    d = quizData(q);
    d.option_count = optCount;

    if (q.published && !Object.values(results).some((r) => r.name)) errors.push('Add at least one result before publishing.');
    if (q.published && !questions.length) errors.push('Add at least one question before publishing.');
    const blocking = errors.filter((e) => !e.startsWith('Another quiz'));
    if (blocking.length) q.published = 0;

    if (q.title) {
      const t = now();
      if (q.id) {
        await s.run(`UPDATE quizzes SET ${FIELDS.map((x) => `${x} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, ...FIELDS.map((x) => q[x]), t, q.id);
      } else {
        const r = await s.run(`INSERT INTO quizzes (${FIELDS.join(', ')}, created_at, updated_at) VALUES (${FIELDS.map(() => '?').join(', ')}, ?, ?)`, ...FIELDS.map((x) => q[x]), t, t);
        q.id = r.meta.last_row_id;
      }
      if (!blocking.length) return withFlash('/admin/edit?id=' + q.id, q.published ? "Saved. It's live." : 'Saved as a draft.');
    }
  }

  const questions = d.questions.length ? d.questions : [{ q: '', options: Array(optCount).fill('') }];
  const letters = LETTERS.slice(0, optCount);
  const cats = await s.all("SELECT DISTINCT category FROM quizzes WHERE category != ''");
  const site = ctx.siteUrl;
  const preview = (src, empty) => `<div class="upload-preview">${src ? `<img src="${h(src)}" alt="">` : `<span>${empty}</span>`}</div>`;
  const fileAccept = 'image/jpeg,image/png,image/webp,image/gif';
  const qRow = (qq, i) => `<div class="q-row">
      <div class="q-head"><span class="q-num">Q${typeof i === 'number' ? i + 1 : ''}</span>
        <div class="q-tools">
          <button type="button" class="btn-sm" data-q="up" aria-label="Move up">↑</button>
          <button type="button" class="btn-sm" data-q="down" aria-label="Move down">↓</button>
          <button type="button" class="btn-sm danger" data-q="remove">Remove</button>
        </div></div>
      <label><span class="sr">Question</span><input class="q-text" name="q[${i}][text]" value="${h(qq.q)}" placeholder="It's 2am and the lights start flickering. You:"></label>
      <div class="opts">${letters.map((L, j) => `<label class="opt"><span>${L}</span><input name="q[${i}][o][${j}]" value="${h(qq.options[j] || '')}" maxlength="140"></label>`).join('')}</div>
    </div>`;
  const checks = seoChecks({ ...q, slug: q.slug || '' });
  const timers = [[0, 'No wait'], [20, '20 minutes'], [60, '1 hour'], [120, '2 hours'], [240, '4 hours'], [1440, '24 hours']];

  const content = `<form method="post" enctype="multipart/form-data" class="editor" id="editor" action="/admin/edit${q.id ? '?id=' + q.id : ''}" data-site="${h(site)}" data-sitename="${h(await s.get('site_name', 'quizzy'))}">
  <div class="row-between sticky-bar">
    <h1>${q.id ? 'Edit quiz' : 'New quiz'}</h1>
    <div class="bar-actions">
      ${q.id ? `<a class="btn-sm" href="/quiz/${h(q.slug)}" target="_blank" rel="noopener">Preview</a>` : ''}
      <label class="switch"><input type="checkbox" name="published" value="1" ${q.published ? 'checked' : ''}> Live</label>
      <button class="btn">Save</button>
    </div>
  </div>

  <section class="card"><h2>1 · Cover card</h2><div class="grid2">
    <div class="stack">
      <label>Title (what people see on the card)<input name="title" id="f-title" value="${h(q.title)}" placeholder="Who would you be in Stranger Things?" required></label>
      <label>Category tag<input name="category" value="${h(q.category)}" placeholder="Stranger Things" list="cats"></label>
      <datalist id="cats">${cats.map((c) => `<option value="${h(c.category)}">`).join('')}</datalist>
      <label class="check"><input type="checkbox" name="featured" value="1" ${q.featured ? 'checked' : ''}> Show it on the home page deck (the 3 big cards)</label>
    </div>
    <div class="stack">
      <div class="upload">${preview(q.cover, 'No cover yet')}
        <label>Cover image<input type="file" name="cover" accept="${fileAccept}" data-preview></label>
        ${q.cover ? '<label class="check"><input type="checkbox" name="cover_remove" value="1"> Remove cover</label>' : ''}
      </div>
      <label>Cover alt text (describe the image for Google and screen readers)<input name="cover_alt" id="f-alt" value="${h(q.cover_alt)}" placeholder="Eleven and her friends on bikes at night"></label>
    </div></div></section>

  <section class="card"><h2>2 · Google &amp; SEO</h2><div class="grid2">
    <div class="stack">
      <label>Page link<span class="prefix-input"><span>${h(site.replace(/^https?:\/\//, ''))}/quiz/</span><input name="slug" id="f-slug" value="${h(q.slug)}" placeholder="stranger-things-character-quiz"></span></label>
      <label>Google title <span class="counter" data-count="f-seotitle" data-min="30" data-max="60"></span><input name="seo_title" id="f-seotitle" value="${h(q.seo_title)}" placeholder="Which Stranger Things Character Are You? (Unhinged Quiz)"></label>
      <label>Google description <span class="counter" data-count="f-seodesc" data-min="110" data-max="160"></span><textarea name="seo_desc" id="f-seodesc" rows="3" placeholder="Answer 15 chaotic questions and find out who you'd be in Hawkins. Results get brutally honest.">${h(q.seo_desc)}</textarea></label>
      <label>Intro text (shows under the cover, and it's what Google reads)<textarea name="intro" id="f-intro" rows="7" placeholder="Write 2 or 3 short paragraphs about the quiz. Use the words people would search for.">${h(q.intro)}</textarea></label>
    </div>
    <div class="stack">
      <div class="gpreview" aria-label="Google preview"><p class="gp-label">How it could look on Google</p>
        <p class="gp-site"><span class="gp-favicon"></span><span><span id="gp-name"></span><br><span class="gp-url" id="gp-url"></span></span></p>
        <p class="gp-title" id="gp-title"></p><p class="gp-desc" id="gp-desc"></p></div>
      <div class="seo-check"><p class="gp-label">SEO checker <span id="seo-score" class="badge"></span></p>
        <ul id="seo-list">${checks.map(([ok, label]) => `<li class="${ok ? 'ok' : 'no'}">${h(label)}</li>`).join('')}</ul></div>
    </div></div></section>

  <section class="card"><h2>3 · Results (the letter they pick most wins)</h2>
    <div class="row-wrap">
      <label>Options per question<select name="option_count" id="f-optcount">${[2, 3, 4, 5, 6].map((i) => `<option value="${i}" ${i === optCount ? 'selected' : ''}>${i} (A to ${LETTERS[i - 1]})</option>`).join('')}</select></label>
      <label>On a tie, show<select name="tiebreak"><option value="first">the tied letter that comes first</option>${LETTERS.map((L) => `<option value="${L}" ${q.tiebreak === L ? 'selected' : ''}>result ${L}</option>`).join('')}</select></label>
    </div>
    <p class="muted small">Changing the number of options? Save once and the question boxes update.</p>
    <div class="results">${LETTERS.map((L, i) => { const r = d.results[L] || {}; return `
      <div class="result-row" data-letter-row="${i}" ${i >= optCount ? 'hidden' : ''}>
        <span class="letter">${L}</span>
        <div class="upload small-up">${preview(r.image, 'image')}
          <input type="file" name="results[${L}][image]" accept="${fileAccept}" aria-label="Result ${L} image" data-preview>
          ${r.image ? `<label class="check small"><input type="checkbox" name="results[${L}][image_remove]" value="1"> remove</label>` : ''}
        </div>
        <div class="stack grow">
          <label>Mostly ${L} means you are...<input name="results[${L}][name]" value="${h(r.name || '')}" placeholder="Killua Zoldyck"></label>
          <label>Funny description<textarea name="results[${L}][desc]" rows="2" placeholder="Loyal to like three people. Dangerous when bored.">${h(r.desc || '')}</textarea></label>
          <label>Image alt text<input name="results[${L}][alt]" value="${h(r.alt || '')}" placeholder="Describe the result image" class="alt-input"></label>
        </div>
      </div>`; }).join('')}</div>
  </section>

  <section class="card"><div class="row-between"><h2>4 · Questions <span class="muted" id="q-count"></span></h2></div>
    <div id="questions">${questions.map((qq, i) => qRow(qq, i)).join('')}</div>
    <button type="button" class="btn ghost" id="add-q">+ Add question</button>
    <p class="muted small">Tip: keep answers under 60 characters so they fit on the cards. Longer ones switch to a list automatically.</p>
  </section>

  <section class="card"><h2>5 · After the quiz: the wait</h2><div class="grid2">
    <div class="stack">
      <label>Wait before the result shows<select name="timer_minutes">${timers.map(([m, lab]) => `<option value="${m}" ${Number(q.timer_minutes) === m ? 'selected' : ''}>${lab}</option>`).join('')}</select></label>
      <label>Friends who must open their link to unlock it now (0 turns it off)<input type="number" name="ref_needed" min="0" max="50" value="${Number(q.ref_needed)}"></label>
    </div>
    <div class="stack">
      <label>"Skip the time" link (opens in a new tab, nofollow)<input name="skip_url" value="${h(q.skip_url)}" placeholder="https://..." inputmode="url"></label>
      <label>"Get the password" link<input name="pass_url" value="${h(q.pass_url)}" placeholder="https://..." inputmode="url"></label>
      <label>4-digit password that reveals the result<input name="unlock_code" value="${h(q.unlock_code)}" inputmode="numeric" maxlength="4" pattern="\\d{4}" placeholder="1234"></label>
    </div></div>
    <p class="muted small">Leave a link empty and its button is hidden. Leave the password empty and the code boxes are hidden.</p>
  </section>
  <div class="save-row"><button class="btn">Save</button></div>
</form>
<template id="q-tpl">${qRow({ q: '', options: [] }, '__i__').replace('placeholder="It\'s 2am and the lights start flickering. You:"', 'placeholder="Your question"')}</template>`;

  return frame(ctx, q.id ? 'Edit quiz' : 'New quiz', content, { flash: readFlash(request), errors });
}

const SETTING_FIELDS = ['site_name', 'alt_name', 'site_url', 'home_title', 'home_desc', 'home_line1', 'home_line2', 'home_about', 'footer_text', 'social_links', 'gsc_verify'];

async function settings(ctx, request) {
  const s = ctx.store;
  const errors = [];
  if (request.method === 'POST') {
    const f = await request.formData();
    for (const k of SETTING_FIELDS) await s.set(k, String(f.get(k) ?? '').trim());
    try {
      const fav = await saveImage(s, f.get('favicon'));
      if (fav) await s.set('favicon', fav);
      const share = await saveImage(s, f.get('share_image'));
      if (share) await s.set('share_image', share);
    } catch (e) { errors.push(e.message); }
    const np = String(f.get('new_password') || '');
    let cookie = {};
    if (np) {
      if (np.length < 8) errors.push('New password needs at least 8 characters.');
      else { await s.set('admin_hash', await hashPassword(np)); cookie = { 'Set-Cookie': await sessionCookie(s) }; }
    }
    if (!errors.length) {
      const r = withFlash('/admin/settings', 'Settings saved.');
      if (cookie['Set-Cookie']) r.headers.append('Set-Cookie', cookie['Set-Cookie']);
      return r;
    }
  }
  const v = async (k, def = '') => h(await s.get(k, def));
  const sitemap = ctx.siteUrl + '/sitemap.xml';
  const content = `<form method="post" enctype="multipart/form-data" class="editor" id="settings">
  <div class="row-between sticky-bar"><h1>Site &amp; SEO</h1><button class="btn">Save</button></div>
  <section class="card"><h2>Your brand</h2><p class="muted">This is what makes your site come up when someone Googles your name.</p>
    <div class="grid2"><div class="stack">
      <label>Site name<input name="site_name" value="${await v('site_name', 'quizzy')}"></label>
      <label>Other spellings people might search (optional)<input name="alt_name" value="${await v('alt_name')}" placeholder="quizzy quiz, quizzy.gg"></label>
      <label>Your domain (fill this in once it's connected)<input name="site_url" value="${await v('site_url')}" placeholder="https://yourdomain.com"></label>
    </div><div class="stack">
      <label>Your social pages, one link per line (tells Google they're all you)<textarea name="social_links" rows="4" placeholder="https://www.tiktok.com/@yourname&#10;https://www.instagram.com/yourname">${await v('social_links')}</textarea></label>
      <label>Logo / favicon (square image)<input type="file" name="favicon" accept="image/png,image/jpeg,image/webp" data-resize="512"></label>
      <label>Default share image (shows when someone sends your home page)<input type="file" name="share_image" accept="image/png,image/jpeg,image/webp"></label>
    </div></div></section>
  <section class="card"><h2>Home page</h2><div class="grid2"><div class="stack">
      <label>Google title <span class="counter" data-count="s-title" data-min="30" data-max="60"></span><input id="s-title" name="home_title" value="${await v('home_title')}" placeholder="${await v('site_name', 'quizzy')} · personality quizzes that already know you"></label>
      <label>Google description <span class="counter" data-count="s-desc" data-min="110" data-max="160"></span><textarea id="s-desc" name="home_desc" rows="3" placeholder="Unhinged personality quizzes about anime, shows and creators. Pick a card and find out who you really are.">${await v('home_desc')}</textarea></label>
    </div><div class="stack">
      <label>Headline line 1<input name="home_line1" value="${await v('home_line1')}" placeholder="pick a card."></label>
      <label>Headline line 2 (blue)<input name="home_line2" value="${await v('home_line2')}" placeholder="it already knows you."></label>
      <label>About text at the bottom (helps Google understand the site)<textarea name="home_about" rows="3">${await v('home_about')}</textarea></label>
      <label>Footer line<input name="footer_text" value="${await v('footer_text')}" placeholder="quizzes that already know you."></label>
    </div></div></section>
  <section class="card"><h2>Google Search Console</h2>
    <ol class="steps">
      <li>Go to <a href="https://search.google.com/search-console" target="_blank" rel="noopener">search.google.com/search-console</a> and click <b>Add property</b>.</li>
      <li>Choose <b>URL prefix</b> and type your domain (for example https://yourdomain.com).</li>
      <li>Pick the <b>HTML tag</b> method. Copy the tag it shows you, paste it below, then press Save here.</li>
      <li>Back in Search Console, press <b>Verify</b>.</li>
      <li>Open <b>Sitemaps</b> on the left, type <code>sitemap.xml</code> and press Submit. Your sitemap: <a href="${h(sitemap)}" target="_blank" rel="noopener">${h(sitemap)}</a></li>
      <li>Optional but fast: use <b>URL inspection</b> on your home page and press <b>Request indexing</b>.</li>
    </ol>
    <label>Verification tag from Search Console<input name="gsc_verify" value="${await v('gsc_verify')}" placeholder='&lt;meta name="google-site-verification" content="..."&gt;'></label>
  </section>
  <section class="card"><h2>Password</h2><label>New creator password (leave empty to keep the current one)<input type="password" name="new_password" autocomplete="new-password" minlength="8"></label></section>
  <div class="save-row"><button class="btn">Save</button></div>
</form>`;
  return frame(ctx, 'Site & SEO', content, { flash: readFlash(request), errors });
}
