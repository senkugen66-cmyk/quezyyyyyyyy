// Public pages: home, quiz pages, sitemap, robots and images.
import { h, html, quizData, iso } from './util.js';

const FONTS = 'https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@500&display=swap';

export function absUrl(ctx, path) {
  if (!path) return '';
  if (/^https?:\/\//.test(path)) return path;
  return ctx.siteUrl + '/' + String(path).replace(/^\/+/, '');
}

async function head(ctx, o) {
  const s = ctx.store;
  const siteName = await s.get('site_name', 'quizzy');
  const title = o.title || siteName;
  const desc = o.description ?? (await s.get('home_desc'));
  const canonical = o.canonical || ctx.siteUrl + '/';
  const image = o.image ?? absUrl(ctx, await s.get('share_image'));
  let verify = await s.get('gsc_verify');
  const m = verify.match(/content="([^"]+)"/);
  if (m) verify = m[1];
  const favicon = await s.get('favicon');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${h(title)}</title>
<meta name="description" content="${h(desc)}">
<link rel="canonical" href="${h(canonical)}">
<meta name="robots" content="${o.noindex ? 'noindex' : 'index, follow, max-image-preview:large'}">
${verify ? `<meta name="google-site-verification" content="${h(verify)}">` : ''}
<meta property="og:site_name" content="${h(siteName)}">
<meta property="og:type" content="${h(o.ogType || 'website')}">
<meta property="og:title" content="${h(title)}">
<meta property="og:description" content="${h(desc)}">
<meta property="og:url" content="${h(canonical)}">
${image ? `<meta property="og:image" content="${h(image)}"><meta name="twitter:image" content="${h(image)}">` : ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#2F3BFF">
${favicon ? `<link rel="icon" href="${h(favicon)}">` : ''}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="${FONTS}" rel="stylesheet">
<link rel="stylesheet" href="/assets/site.css?v=2">
${(o.jsonld || []).map((ld) => `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body class="${h(o.bodyClass || '')}">`;
}

async function foot(ctx) {
  const s = ctx.store;
  return `<footer class="foot">
  <a class="wordmark" href="/">${h(await s.get('site_name', 'quizzy'))}</a>
  <p>${h(await s.get('footer_text', 'quizzes that already know you.'))}</p>
</footer>
</body>
</html>`;
}

async function brandJsonld(ctx) {
  const s = ctx.store;
  const siteName = await s.get('site_name', 'quizzy');
  const same = (await s.get('social_links')).split('\n').map((x) => x.trim()).filter(Boolean);
  const org = { '@context': 'https://schema.org', '@type': 'Organization', name: siteName, url: ctx.siteUrl + '/' };
  const fav = await s.get('favicon');
  if (fav) org.logo = absUrl(ctx, fav);
  if (same.length) org.sameAs = same;
  const site = { '@context': 'https://schema.org', '@type': 'WebSite', name: siteName, url: ctx.siteUrl + '/' };
  const alt = await s.get('alt_name');
  if (alt) site.alternateName = alt;
  return [org, site];
}

export async function home(ctx) {
  const s = ctx.store;
  const quizzes = await s.all('SELECT * FROM quizzes WHERE published = 1 ORDER BY featured DESC, created_at DESC');
  const deck = quizzes.slice(0, 3);
  const rest = quizzes.slice(3);
  const siteName = await s.get('site_name', 'quizzy');
  const count = (q) => quizData(q).questions.length;

  let body = await head(ctx, {
    title: await s.get('home_title', `${siteName} · personality quizzes that already know you`),
    description: await s.get('home_desc', 'Unhinged personality quizzes about anime, shows and creators. Pick a card and find out who you really are.'),
    canonical: ctx.siteUrl + '/',
    jsonld: await brandJsonld(ctx),
    bodyClass: 'home',
  });
  body += `<main class="screen">
  <header class="topbar"><a class="wordmark" href="/">${h(siteName)}</a></header>
  <h1 class="hero-title">${h(await s.get('home_line1', 'pick a card.'))}<br><em>${h(await s.get('home_line2', 'it already knows you.'))}</em></h1>`;

  if (!quizzes.length) {
    body += `<p class="empty">No quizzes yet. Make your first one in the <a href="/admin">creator panel</a>.</p>`;
  } else {
    body += `<div class="deck deck-${deck.length}">` + deck.map((q, i) => `
      <a class="deck-card pos-${i}" href="/quiz/${h(q.slug)}">
        <span class="deck-cover">${q.cover ? `<img src="${h(q.cover)}" alt="${h(q.cover_alt || q.title)}" loading="${i ? 'lazy' : 'eager'}">` : ''}</span>
        <span class="deck-meta">${h(String(q.category).toUpperCase())}${q.category ? ' · ' : ''}${count(q)} Q</span>
        <span class="deck-title">${h(q.title)}</span>
      </a>`).join('') + `</div>`;
    if (rest.length) {
      body += `<h2 class="label">more readings</h2><ul class="list">` + rest.map((q) => `
        <li><a href="/quiz/${h(q.slug)}">
          <span class="thumb">${q.cover ? `<img src="${h(q.cover)}" alt="${h(q.cover_alt || q.title)}" loading="lazy">` : ''}</span>
          <span class="list-title">${h(q.title)}</span>
          <span class="mono">${count(q)} Q</span>
        </a></li>`).join('') + `</ul>`;
    }
  }
  const about = await s.get('home_about');
  if (about) body += `<section class="about"><p>${h(about).replace(/\n/g, '<br>')}</p></section>`;
  body += `</main>` + (await foot(ctx));
  return html(body, 200, { 'Cache-Control': 'public, max-age=60' });
}

export async function quizPage(ctx, slug) {
  const s = ctx.store;
  const quiz = await s.first('SELECT * FROM quizzes WHERE slug = ?', slug);
  const siteName = await s.get('site_name', 'quizzy');

  if (!quiz || (!quiz.published && !ctx.isAdmin)) {
    const body = (await head(ctx, { title: `Quiz not found · ${siteName}`, noindex: true }))
      + `<main class="screen"><header class="topbar"><a class="wordmark" href="/">${h(siteName)}</a></header>
      <h1 class="hero-title">this card <em>doesn't exist.</em></h1><p><a href="/">Pick another one</a></p></main>`
      + (await foot(ctx));
    return html(body, 404);
  }

  const d = quizData(quiz);
  const questions = d.questions;
  const results = {};
  for (const [L, r] of Object.entries(d.results)) {
    if (!r || !r.name) continue;
    results[L] = { name: r.name, desc: r.desc || '', image: r.image || '', alt: r.alt || r.name };
  }
  const canonical = `${ctx.siteUrl}/quiz/${quiz.slug}`;
  const seoTitle = quiz.seo_title || quiz.title;
  const seoDesc = quiz.seo_desc || String(quiz.intro || '').trim().slice(0, 155);
  const image = quiz.cover ? absUrl(ctx, quiz.cover) : '';
  const n = questions.length;
  const cat = quiz.category || quiz.title;

  const config = {
    slug: quiz.slug, questions, results, tiebreak: quiz.tiebreak,
    timerMinutes: Number(quiz.timer_minutes), refNeeded: Number(quiz.ref_needed),
    skipUrl: quiz.skip_url, passUrl: quiz.pass_url, hasCode: quiz.unlock_code !== '',
    shareUrl: canonical, title: quiz.title, api: { ref: '/api/ref', unlock: '/api/unlock' },
  };

  const jsonld = [
    {
      '@context': 'https://schema.org', '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: siteName, item: ctx.siteUrl + '/' },
        { '@type': 'ListItem', position: 2, name: quiz.title, item: canonical },
      ],
    },
    Object.fromEntries(Object.entries({
      '@context': 'https://schema.org', '@type': 'CreativeWork', name: quiz.title, headline: seoTitle,
      description: seoDesc, image: image || null, url: canonical,
      datePublished: iso(quiz.created_at), dateModified: iso(quiz.updated_at), genre: quiz.category || null,
      publisher: { '@type': 'Organization', name: siteName, url: ctx.siteUrl + '/' },
    }).filter(([, v]) => v !== null)),
  ];

  const intro = String(quiz.intro || '').trim();
  const introHtml = intro ? `<div class="intro-text">${intro.split(/\n\s*\n/).map((p) => `<p>${h(p).replace(/\n/g, '<br>')}</p>`).join('')}</div>` : '';
  const ref = Number(quiz.ref_needed);
  const backIcon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
  const arrow = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg>';

  let body = await head(ctx, {
    title: `${seoTitle} · ${siteName}`, description: seoDesc, canonical, image,
    ogType: 'article', noindex: !quiz.published, bodyClass: 'quiz', jsonld,
  });
  body += `<main class="screen" id="app">
  ${quiz.published ? '' : '<p class="draft-note">Draft preview. Only you can see this page.</p>'}
  <section data-screen="intro">
    <header class="topbar"><a class="wordmark" href="/">${h(siteName)}</a></header>
    <div class="intro-card">
      <div class="intro-cover">${quiz.cover ? `<img src="${h(quiz.cover)}" alt="${h(quiz.cover_alt || quiz.title)}">` : ''}</div>
      <p class="meta">${h(String(quiz.category).toUpperCase())}${quiz.category ? ' · ' : ''}${n} cards</p>
      <h1 class="intro-title">${h(quiz.title)}</h1>
    </div>
    ${introHtml}
    <button class="btn btn-blue" type="button" data-action="start">Draw ${n} cards</button>
  </section>

  <section data-screen="question" hidden>
    <div class="qbar">
      <button class="icon-btn" type="button" data-action="back" aria-label="Previous question">${backIcon}</button>
      <span class="qbar-name">${h(cat)}</span>
      <span class="mono" data-bind="count">1 / ${n}</span>
    </div>
    <div class="progress"><div data-bind="progress"></div></div>
    <h2 class="q-text" data-bind="question"></h2>
    <div class="answers" data-bind="answers"></div>
    <p class="hint">tap a card. no take-backs.</p>
  </section>

  <section data-screen="wait" class="dark" hidden>
    <p class="meta-light">${h(cat)} · ${n} of ${n} done</p>
    <div class="typing-row">
      <h2 class="wait-title">your result is <em>typing</em></h2>
      <span class="typing" aria-hidden="true"><i></i><i></i><i></i></span>
    </div>
    <div class="facedown-row">
      <div class="facedown" aria-hidden="true"><span>?</span></div>
      <div>
        <span class="countdown" data-bind="countdown" aria-live="polite">--:--:--</span>
        <span class="small-light">until the card flips. come back, or skip the line.</span>
      </div>
    </div>
    ${ref > 0 ? `<div class="ref">
      <div class="ref-head"><span>send it to ${ref} friends to flip it now</span><span class="mono" data-bind="refcount">0 / ${ref}</span></div>
      <div class="ref-bar"><div data-bind="refbar"></div></div>
      <button class="btn btn-blue" type="button" data-action="share-ref">Send to friends</button>
      <p class="small-light" data-bind="refnote">It counts when a friend opens your link.</p>
    </div>` : ''}
    ${quiz.skip_url ? `<a class="btn btn-light" href="${h(quiz.skip_url)}" target="_blank" rel="nofollow noopener" data-action="skip">Skip the time</a>` : ''}
    ${quiz.unlock_code ? `
      <div class="divider"><span>or unlock it with a code</span></div>
      ${quiz.pass_url ? `<a class="btn-outline" href="${h(quiz.pass_url)}" target="_blank" rel="nofollow noopener">Get the password ${arrow}</a>` : ''}
      <form class="code-form" data-action="code">
        <fieldset>
          <legend>Type the 4-digit password</legend>
          <div class="code-boxes">${[1, 2, 3, 4].map((i) => `<label><span class="sr">Digit ${i}</span><input type="text" inputmode="numeric" pattern="[0-9]" maxlength="1" autocomplete="one-time-code" required></label>`).join('')}</div>
        </fieldset>
        <p class="code-error" data-bind="codeerror" role="alert"></p>
        <button class="btn btn-blue" type="submit">Flip my card</button>
      </form>` : ''}
  </section>

  <section data-screen="result" hidden>
    <p class="meta">the card flipped. you are...</p>
    <div class="result-card">
      <div class="result-img" data-bind="rimg"></div>
      <div class="result-body"><h2 class="result-name" data-bind="rname"></h2><p class="result-desc" data-bind="rdesc"></p></div>
    </div>
    <p class="mono small" data-bind="rstat"></p>
    <button class="btn btn-blue" type="button" data-action="share">Send it to a friend</button>
    <div class="btn-row">
      <button class="btn btn-ghost" type="button" data-action="retake">Retake</button>
      <a class="btn btn-ghost" href="/">More quizzes</a>
    </div>
  </section>
</main>
<script>window.QUIZ = ${JSON.stringify(config).replace(/</g, '\\u003c').replace(/&/g, '\\u0026')};</script>
<script src="/assets/quiz.js?v=2" defer></script>
${await foot(ctx)}`;
  return html(body, 200, { 'Cache-Control': quiz.published ? 'public, max-age=60' : 'no-store' });
}

export async function sitemap(ctx) {
  const rows = await ctx.store.all('SELECT slug, updated_at, cover FROM quizzes WHERE published = 1 ORDER BY updated_at DESC');
  const latest = rows.length ? Math.max(...rows.map((r) => r.updated_at)) : Math.floor(Date.now() / 1000);
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n';
  xml += `  <url><loc>${h(ctx.siteUrl + '/')}</loc><lastmod>${iso(latest)}</lastmod></url>\n`;
  for (const r of rows) {
    xml += `  <url><loc>${h(`${ctx.siteUrl}/quiz/${r.slug}`)}</loc><lastmod>${iso(r.updated_at)}</lastmod>`;
    if (r.cover) xml += `<image:image><image:loc>${h(absUrl(ctx, r.cover))}</image:loc></image:image>`;
    xml += '</url>\n';
  }
  xml += '</urlset>';
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=600' } });
}

export function robots(ctx) {
  return new Response(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${ctx.siteUrl}/sitemap.xml\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

export async function image(ctx, key, request, cfctx) {
  const cache = caches.default;
  const hit = await cache.match(request);
  if (hit) return hit;
  const row = await ctx.store.first('SELECT type, data FROM images WHERE key = ?', key);
  if (!row) return new Response('Not found', { status: 404 });
  const res = new Response(new Uint8Array(row.data), {
    headers: { 'Content-Type': row.type, 'Cache-Control': 'public, max-age=31536000, immutable' },
  });
  cfctx.waitUntil(cache.put(request, res.clone()));
  return res;
}
