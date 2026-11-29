// Database: Cloudflare D1. Tables are created automatically the first time the site runs.
import { randomHex, sha256 } from './util.js';

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT)`,
  `CREATE TABLE IF NOT EXISTS quizzes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    category TEXT DEFAULT '',
    cover TEXT DEFAULT '',
    cover_alt TEXT DEFAULT '',
    intro TEXT DEFAULT '',
    seo_title TEXT DEFAULT '',
    seo_desc TEXT DEFAULT '',
    timer_minutes INTEGER DEFAULT 120,
    ref_needed INTEGER DEFAULT 6,
    skip_url TEXT DEFAULT '',
    pass_url TEXT DEFAULT '',
    unlock_code TEXT DEFAULT '',
    tiebreak TEXT DEFAULT 'first',
    published INTEGER DEFAULT 0,
    featured INTEGER DEFAULT 0,
    data TEXT DEFAULT '{}',
    created_at INTEGER,
    updated_at INTEGER
  )`,
  `CREATE TABLE IF NOT EXISTS ref_codes (code TEXT PRIMARY KEY, quiz_id INTEGER, owner TEXT, created_at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS ref_visits (code TEXT, visitor TEXT, ip TEXT, created_at INTEGER, PRIMARY KEY (code, visitor))`,
  `CREATE TABLE IF NOT EXISTS attempts (ip TEXT, at INTEGER)`,
  `CREATE TABLE IF NOT EXISTS images (key TEXT PRIMARY KEY, type TEXT, data BLOB, created_at INTEGER)`,
];

let ready = false;

export class Store {
  constructor(env) {
    this.db = env.DB;
    this.cache = null;
  }

  async init() {
    if (ready) return;
    await this.db.batch(SCHEMA.map((s) => this.db.prepare(s)));
    ready = true;
  }

  async settings() {
    if (!this.cache) {
      const { results } = await this.db.prepare('SELECT k, v FROM settings').all();
      this.cache = Object.fromEntries(results.map((r) => [r.k, r.v]));
    }
    return this.cache;
  }

  async get(key, fallback = '') {
    const s = await this.settings();
    return s[key] !== undefined && s[key] !== '' ? s[key] : fallback;
  }

  async set(key, value) {
    await this.db.prepare('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind(key, String(value)).run();
    if (this.cache) this.cache[key] = String(value);
  }

  async secret(name) {
    let v = await this.get(name);
    if (!v) { v = randomHex(32); await this.set(name, v); }
    return v;
  }

  async ipHash(request) {
    const ip = request.headers.get('CF-Connecting-IP') || '0.0.0.0';
    return sha256((await this.secret('salt')) + ip);
  }

  all(sql, ...args) { return this.db.prepare(sql).bind(...args).all().then((r) => r.results); }
  first(sql, ...args) { return this.db.prepare(sql).bind(...args).first(); }
  run(sql, ...args) { return this.db.prepare(sql).bind(...args).run(); }
}
