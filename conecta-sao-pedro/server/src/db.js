import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { config, DEFAULT_PLANS, DEFAULT_AD_PACKAGES, DEFAULT_SETTINGS } from './config.js';

if(config.dbPath !== ':memory:'){
    fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });
}

export const db = new Database(config.dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        bairro TEXT,
        avatar_url TEXT,
        created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS businesses (
        id INTEGER PRIMARY KEY,
        owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        category TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        whatsapp TEXT,
        phone TEXT,
        instagram TEXT,
        address TEXT,
        bairro TEXT NOT NULL,
        lat REAL,
        lng REAL,
        logo_url TEXT,
        cover_url TEXT,
        hours TEXT,
        document TEXT,
        delivery INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active',
        verified INTEGER NOT NULL DEFAULT 0,
        search_text TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_businesses_owner ON businesses(owner_id);
    CREATE INDEX IF NOT EXISTS idx_businesses_status ON businesses(status, category);

    CREATE TABLE IF NOT EXISTS claims (
        id INTEGER PRIMARY KEY,
        business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        message TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS plans (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL,
        price_cents INTEGER NOT NULL,
        days INTEGER NOT NULL,
        features TEXT NOT NULL,
        highlights TEXT NOT NULL,
        sort INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS ad_packages (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        days INTEGER NOT NULL,
        price_cents INTEGER NOT NULL,
        sort INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subscriptions (
        business_id INTEGER PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
        plan_id TEXT NOT NULL REFERENCES plans(id),
        started_at TEXT NOT NULL,
        current_period_end TEXT NOT NULL,
        is_trial INTEGER NOT NULL DEFAULT 0,
        reminded_for TEXT
    );

    CREATE TABLE IF NOT EXISTS ads (
        id INTEGER PRIMARY KEY,
        business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        text TEXT NOT NULL DEFAULT '',
        image_url TEXT,
        cta TEXT NOT NULL DEFAULT 'profile',
        package_id TEXT NOT NULL,
        days INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'awaiting_payment',
        starts_at TEXT,
        ends_at TEXT,
        impressions INTEGER NOT NULL DEFAULT 0,
        clicks INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ads_running ON ads(status, ends_at);

    CREATE TABLE IF NOT EXISTS payments (
        id INTEGER PRIMARY KEY,
        reference TEXT NOT NULL UNIQUE,
        business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        kind TEXT NOT NULL,
        plan_id TEXT,
        ad_id INTEGER REFERENCES ads(id) ON DELETE SET NULL,
        days INTEGER NOT NULL,
        description TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        method TEXT NOT NULL,
        provider TEXT NOT NULL,
        provider_id TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        pix_code TEXT,
        pix_qr TEXT,
        checkout_url TEXT,
        expires_at TEXT,
        paid_at TEXT,
        applied INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_payments_business ON payments(business_id, created_at);

    CREATE TABLE IF NOT EXISTS posts (
        id INTEGER PRIMARY KEY,
        business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
        caption TEXT NOT NULL,
        images TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_posts_business ON posts(business_id, id);

    CREATE TABLE IF NOT EXISTS post_likes (
        post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        PRIMARY KEY (post_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS post_saves (
        post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        PRIMARY KEY (post_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS comments (
        id INTEGER PRIMARY KEY,
        post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        text TEXT NOT NULL,
        created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id, id);

    CREATE TABLE IF NOT EXISTS follows (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        PRIMARY KEY (user_id, business_id)
    );

    CREATE TABLE IF NOT EXISTS offers (
        id INTEGER PRIMARY KEY,
        business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
        product TEXT NOT NULL,
        search_text TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'outros',
        unit TEXT NOT NULL DEFAULT 'un',
        price_cents INTEGER NOT NULL,
        old_price_cents INTEGER,
        image_url TEXT,
        valid_from TEXT NOT NULL,
        valid_until TEXT NOT NULL,
        created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_offers_valid ON offers(valid_until, valid_from);
    CREATE INDEX IF NOT EXISTS idx_offers_business ON offers(business_id, valid_until);

    CREATE TABLE IF NOT EXISTS coupons (
        id INTEGER PRIMARY KEY,
        business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        valid_until TEXT NOT NULL,
        max_claims INTEGER,
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS coupon_claims (
        id INTEGER PRIMARY KEY,
        coupon_id INTEGER NOT NULL REFERENCES coupons(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        code TEXT NOT NULL UNIQUE,
        used_at TEXT,
        created_at TEXT NOT NULL,
        UNIQUE (coupon_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS reviews (
        business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        rating INTEGER NOT NULL,
        text TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        PRIMARY KEY (business_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS notices (
        id INTEGER PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        text TEXT NOT NULL,
        image_url TEXT,
        contact TEXT,
        bairro TEXT,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_notices_active ON notices(expires_at, id);

    CREATE TABLE IF NOT EXISTS reports (
        id INTEGER PRIMARY KEY,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        target_type TEXT NOT NULL,
        target_id INTEGER NOT NULL,
        reason TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open',
        created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
        id INTEGER PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        body TEXT NOT NULL DEFAULT '',
        link TEXT,
        read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, id);

    CREATE TABLE IF NOT EXISTS stories (
        id INTEGER PRIMARY KEY,
        business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
        image_url TEXT NOT NULL,
        caption TEXT NOT NULL DEFAULT '',
        views INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_stories_active ON stories(expires_at, business_id);

    CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY,
        business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        section TEXT NOT NULL DEFAULT '',
        price_cents INTEGER NOT NULL,
        image_url TEXT,
        available INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_products_business ON products(business_id, section, name);

    CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
        user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        customer_name TEXT NOT NULL,
        customer_phone TEXT,
        status TEXT NOT NULL DEFAULT 'new',
        fulfillment TEXT NOT NULL,
        address TEXT,
        payment_method TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        subtotal_cents INTEGER NOT NULL,
        delivery_fee_cents INTEGER NOT NULL DEFAULT 0,
        total_cents INTEGER NOT NULL,
        cancel_reason TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_orders_business ON orders(business_id, status, id);
    CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, id);

    CREATE TABLE IF NOT EXISTS order_items (
        id INTEGER PRIMARY KEY,
        order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
        name TEXT NOT NULL,
        price_cents INTEGER NOT NULL,
        quantity INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

    CREATE TABLE IF NOT EXISTS business_stats (
        business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
        day TEXT NOT NULL,
        type TEXT NOT NULL,
        count INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (business_id, day, type)
    );
`);

// Colunas acrescentadas depois da primeira versão: entram em bancos que já existem sem perder dados.
function addColumn(table, column, definition){
    const exists = db.prepare(`PRAGMA table_info(${table})`).all().some((item) => item.name === column);
    if(!exists){
        db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
}
addColumn('users', 'blocked', 'INTEGER NOT NULL DEFAULT 0');
addColumn('notices', 'pinned', 'INTEGER NOT NULL DEFAULT 0');
addColumn('businesses', 'orders_enabled', 'INTEGER NOT NULL DEFAULT 1');
addColumn('businesses', 'delivery_fee_cents', 'INTEGER NOT NULL DEFAULT 0');
addColumn('businesses', 'pix_key', 'TEXT');
addColumn('businesses', 'website', 'TEXT');
// De onde veio o cadastro quando não foi digitado no aplicativo: 'overture', 'osm' ou 'planilha'.
addColumn('businesses', 'source', 'TEXT');
addColumn('businesses', 'source_id', 'TEXT');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_businesses_source ON businesses(source, source_id) WHERE source_id IS NOT NULL');

// Planos, pacotes de anúncio e ajustes nascem com os valores padrão e depois ficam por conta do admin.
const insertPlan = db.prepare(`
    INSERT OR IGNORE INTO plans (id, name, description, price_cents, days, features, highlights, sort)
    VALUES (@id, @name, @description, @price_cents, @days, @features, @highlights, @sort)
`);
for(const plan of DEFAULT_PLANS){
    insertPlan.run({ ...plan, features: JSON.stringify(plan.features), highlights: JSON.stringify(plan.highlights) });
}

const insertPackage = db.prepare(`
    INSERT OR IGNORE INTO ad_packages (id, name, days, price_cents, sort)
    VALUES (@id, @name, @days, @price_cents, @sort)
`);
for(const pack of DEFAULT_AD_PACKAGES){
    insertPackage.run(pack);
}

const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
for(const [key, value] of Object.entries(DEFAULT_SETTINGS)){
    insertSetting.run(key, value);
}

export function getSetting(key){
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    return row ? row.value : null;
}

export function listPlans(){
    return db.prepare('SELECT * FROM plans ORDER BY sort').all().map((plan) => ({
        ...plan,
        features: JSON.parse(plan.features),
        highlights: JSON.parse(plan.highlights)
    }));
}

export function getPlan(id){
    return listPlans().find((plan) => plan.id === id) || null;
}

export function listAdPackages(){
    return db.prepare('SELECT * FROM ad_packages ORDER BY sort').all();
}
