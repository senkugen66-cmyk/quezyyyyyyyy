// quizzy on Cloudflare Workers. Every request comes through here.
import { Store } from './db.js';
import { home, quizPage, sitemap, robots, image } from './pages.js';
import { refApi, unlockApi } from './api.js';
import { adminRoute, isAdmin } from './admin.js';

export default {
  async fetch(request, env, cfctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    const store = new Store(env);
    try {
      await store.init();
      const siteUrl = ((await store.get('site_url')) || url.origin).replace(/\/+$/, '');
      const ctx = { store, siteUrl, isAdmin: false };

      if (path.startsWith('/img/')) return image(ctx, path.slice(5), request, cfctx);
      if (path === '/api/ref') return refApi(ctx, request, url);
      if (path === '/api/unlock' && request.method === 'POST') return unlockApi(ctx, request);
      if (path === '/sitemap.xml') return sitemap(ctx);
      if (path === '/robots.txt') return robots(ctx);

      ctx.isAdmin = await isAdmin(store, request);
      if (path === '/admin' || path.startsWith('/admin/')) return adminRoute(ctx, request, url);
      if (path === '/' || path === '/index.html') return home(ctx);
      const m = path.match(/^\/quiz\/([a-z0-9-]+)\/?$/);
      if (m) return quizPage(ctx, m[1]);
      return quizPage(ctx, '\u0000'); // friendly 404 page
    } catch (err) {
      console.error(err);
      return new Response('Something went wrong. Please try again in a moment.', { status: 500 });
    }
  },
};
