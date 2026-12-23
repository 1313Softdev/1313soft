const express = require('express');
const mysql = require('mysql2/promise');
const nodemailer = require('nodemailer');
const multer = require('multer');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const { randomBytes, scryptSync, timingSafeEqual, createHash, createHmac } = require('node:crypto');
const { readFile } = require('node:fs/promises');
const path = require('node:path');

const fs = require('node:fs');
const envFile = path.join(__dirname, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !Object.hasOwn(process.env, m[1])) {
      process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
}
const env = process.env;
const app = express();
const production = env.NODE_ENV === 'production';
if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD_HASH || !env.DATABASE_URL || !env.FORM_SECRET || env.FORM_SECRET.length < 32) {
  throw new Error('Set DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD_HASH and a FORM_SECRET of at least 32 characters.');
}
const db = mysql.createPool(env.DATABASE_URL);
const createMailer = s => {
  const host = s.smtpHost || env.SMTP_HOST;
  const port = Number(s.smtpPort || env.SMTP_PORT || 587);
  const user = s.smtpUser || env.SMTP_USER;
  const pass = s.smtpPassword || env.SMTP_PASSWORD;
  const from = s.smtpFrom || env.SMTP_FROM;
  if (!host || !from || (user && !pass)) return null;
  return {
    from,
    transport: nodemailer.createTransport({
      host, port,
      secure: String(port) === '465', requireTLS: String(port) !== '465',
      auth: user ? { user, pass } : undefined,
      connectionTimeout: 10000, socketTimeout: 15000
    })
  };
};
const fields = {
  company: ['Company name', '1313 Software Developers', 120],
  headline: ['Home headline', 'Build smarter. Grow further.', 120],
  intro: ['Home introduction', 'Business software, web applications and automation built around the way you work.', 500],
  about: ['About the company', 'We develop practical software for businesses in India and worldwide.', 2000],
  services: ['Services (one per line)', 'Billing & Accounting\nCRM & Automation\nWeb & SaaS Development\nMLM Platforms\nBlockchain Development\nBlogs & Business Websites', 2000],
  title: ['SEO page title', '1313 Software Developers | Business Software & Web Apps', 160],
  description: ['Meta description', 'Custom billing software, CRM, SaaS and business websites from 1313 Software Developers.', 320],
  keywords: ['Meta keywords', '', 320],
  canonical: ['Canonical URL', '', 2048],
  socialImage: ['Social sharing image URL', '', 2048],
  verification: ['Google site verification token', '', 255],
  publicEmail: ['Public email address', '', 254],
  contactEmail: ['Private enquiry recipient', '', 254],
  phone: ['Public phone number', '', 50],
  address: ['Office address', '', 500],
  facebook: ['Facebook URL', '', 2048],
  instagram: ['Instagram URL', '', 2048],
  youtube: ['YouTube URL', '', 2048],
  linkedin: ['LinkedIn URL', '', 2048],
  whatsapp: ['WhatsApp URL or number', '', 2048],
  smtpHost: ['SMTP host', env.SMTP_HOST || '', 255],
  smtpPort: ['SMTP port', env.SMTP_PORT || '587', 10],
  smtpUser: ['SMTP username', env.SMTP_USER || '', 254],
  smtpPassword: ['SMTP password / App password', '', 255],
  smtpFrom: ['SMTP from address', env.SMTP_FROM || '', 254],
  publisher: ['AdSense publisher ID', '', 40],
  adSlot: ['AdSense slot ID', '', 30],
  admob: ['AdMob dashboard or reference URL', '', 2048],
  adApp: ['AdMob app ID', '', 70],
  adUnit: ['AdMob ad unit ID', '', 70]
};
const groups = {
  'Website content': ['company','headline','intro','about','services','publicEmail','phone','address','facebook','instagram','youtube','linkedin','whatsapp'],
  'Search and sharing': ['title','description','keywords','canonical','socialImage','verification'],
  'Contact and email': ['contactEmail','smtpHost','smtpPort','smtpUser','smtpPassword','smtpFrom'],
  'Advertising': ['publisher','adSlot','admob','adApp','adUnit']
};
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 10, fieldSize: 10000 } });
const limited = (limit, windowMs) => rateLimit({ limit, windowMs, standardHeaders: 'draft-7', legacyHeaders: false });
const digest = value => createHash('sha256').update(value).digest('hex');
const equal = (a, b) => timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)));
const csrf = value => createHmac('sha256', env.FORM_SECRET).update(value).digest('hex');
const clean = (obj, key, max) => {
  const value = typeof obj[key] === 'string' ? obj[key].trim() : '';
  if (value.length > max) throw Object.assign(new Error(`The ${key} field is too long.`), { status: 400 });
  return value;
};
const email = value => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
const web = value => {
  try { const url = new URL(value); return /^https?:$/.test(url.protocol) && !url.username && !url.password; }
  catch { return false; }
};
const requireInput = (ok, message) => { if (!ok) throw Object.assign(new Error(message), { status: 400 }); };
const getSettings = async () => {
  const [rows] = await db.query('SELECT name, value FROM settings');
  return { ...Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field[1]])),
    ...Object.fromEntries(rows.map(row => [row.name, row.value])) };
};
const cookie = req => /(?:^|;\s*)admin_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
if (env.TRUST_PROXY_HOPS) app.set('trust proxy', Number(env.TRUST_PROXY_HOPS));
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(helmet({
  contentSecurityPolicy: { directives: {
    scriptSrc: ["'self'", 'https://pagead2.googlesyndication.com'],
    styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
    imgSrc: ["'self'", 'data:', 'https:', 'http:'],
    frameSrc: ['https://googleads.g.doubleclick.net','https://tpc.googlesyndication.com','https://*.google.com'],
    connectSrc: ["'self'", 'https://*.googlesyndication.com','https://*.doubleclick.net','https://*.google.com'],
    upgradeInsecureRequests: production ? [] : null
  }}, crossOriginEmbedderPolicy: false, strictTransportSecurity: production ? undefined : false
}));
app.use(express.urlencoded({ extended: false, limit: '32kb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', async (_req, res) => { await db.query('SELECT 1'); res.json({ ok: true }); });

app.get('/', async (req, res) => {
  const s = await getSettings();
  const [products] = await db.query('SELECT id,name,category,description,url,image_url,image_type FROM products WHERE published=1 ORDER BY id DESC');
  res.render('home', { s, products, status: ['sent','saved','failed'].includes(req.query.contact) ? req.query.contact : '' });
});
app.get('/blockchain-development', async (req, res) => {
  const s = await getSettings();
  res.render('blockchain', { s, status: ['sent','saved','failed'].includes(req.query.contact) ? req.query.contact : '' });
});
app.get('/product-image/:id', async (req, res) => {
  const [rows] = await db.execute('SELECT image_data,image_type FROM products WHERE id=? AND published=1', [req.params.id]);
  if (!rows[0]?.image_data) return res.sendStatus(404);
  res.type(rows[0].image_type).send(rows[0].image_data);
});
app.post('/contact', limited(5, 15 * 60000), async (req, res) => {
  const name = clean(req.body, 'name', 120);
  const from = clean(req.body, 'email', 254);
  const phone = clean(req.body, 'phone', 40);
  const countryCode = clean(req.body, 'countryCode', 10);
  const service = clean(req.body, 'service', 120);
  const rawMessage = clean(req.body, 'message', 3500);
  const returnTo = req.body.returnTo === '/blockchain-development' ? '/blockchain-development' : '/';
  const anchor = returnTo === '/blockchain-development' ? '#quote-form' : '#contact';
  if (req.body.website) return res.redirect(303, `${returnTo}${anchor}`);
  requireInput(name && email(from) && rawMessage, 'Enter your name, a valid email address and a message.');
  const extra = [
    phone ? `Phone: ${countryCode ? countryCode + ' ' : ''}${phone}` : '',
    service ? `Service: ${service}` : ''
  ].filter(Boolean).join('\n');
  const message = extra ? `${extra}\n\n${rawMessage}` : rawMessage;
  const s = await getSettings();
  const { contactEmail } = s;
  const [result] = await db.execute('INSERT INTO enquiries (name,email,message,recipient) VALUES (?,?,?,?)', [name, from, message, contactEmail]);
  const activeMailer = createMailer(s);
  if (!activeMailer || !contactEmail) return res.redirect(303, `${returnTo}?contact=saved${anchor}`);
  try {
    const delivery = await activeMailer.transport.sendMail({ from: activeMailer.from, to: contactEmail, replyTo: from, subject: service ? `New enquiry: ${service}` : 'New website enquiry', text: `Name: ${name}\nEmail: ${from}\n\n${message}` });
    if (!delivery.accepted.length) throw new Error('Recipient rejected');
  } catch {
    await db.execute("UPDATE enquiries SET delivery='failed' WHERE id=?", [result.insertId]);
    return res.redirect(303, `${returnTo}?contact=failed${anchor}`);
  }
  await db.execute("UPDATE enquiries SET delivery='sent' WHERE id=?", [result.insertId]);
  res.redirect(303, `${returnTo}?contact=sent${anchor}`);
});

app.use('/admin', (_req, res, next) => { res.set('Cache-Control', 'no-store'); res.set('X-Robots-Tag', 'noindex'); next(); });
app.get('/admin/login', (_req, res) => {
  const nonce = randomBytes(32).toString('hex');
  res.cookie('login_nonce', nonce, { httpOnly: true, secure: production, sameSite: 'strict', maxAge: 600000, path: '/admin/login' });
  res.render('login', { error: '', token: csrf(nonce) });
});
app.post('/admin/login', limited(8, 15 * 60000), async (req, res) => {
  const nonce = /(?:^|;\s*)login_nonce=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  requireInput(nonce && equal(csrf(nonce), clean(req.body,'csrf',64)), 'Reload the sign-in page and try again.');
  const [salt, expected] = env.ADMIN_PASSWORD_HASH.split(':');
  const password = clean(req.body, 'password', 1024);
  const actual = scryptSync(password, salt, 64).toString('hex');
  if (!equal(clean(req.body,'email',254).toLowerCase(), env.ADMIN_EMAIL.toLowerCase()) || !equal(actual, expected)) {
    return res.status(401).render('login', { error: 'Email or password is incorrect.', token: csrf(nonce) });
  }
  const token = randomBytes(32).toString('hex');
  await db.execute('DELETE FROM admin_sessions WHERE expires <= NOW()');
  const previous = cookie(req);
  if (previous) await db.execute('DELETE FROM admin_sessions WHERE token=?', [digest(previous)]);
  await db.execute('INSERT INTO admin_sessions VALUES (?,DATE_ADD(NOW(), INTERVAL 12 HOUR))', [digest(token)]);
  res.cookie('admin_session', token, { httpOnly: true, secure: production, sameSite: 'strict', maxAge: 43200000, path: '/admin' });
  res.redirect(303, '/admin');
});
app.use('/admin', async (req, res, next) => {
  const token = cookie(req);
  if (token) {
    const [rows] = await db.execute('SELECT token FROM admin_sessions WHERE token=? AND expires>NOW()', [digest(token)]);
    if (rows.length) { res.locals.token = csrf(token); return next(); }
  }
  res.redirect(303, '/admin/login');
});
function protect(req, res, next) {
  requireInput(equal(res.locals.token, clean(req.body, 'csrf', 64)), 'Reload the dashboard and try again.');
  next();
}
app.get('/admin', async (req, res) => {
  const [s, [products], [enquiries]] = await Promise.all([
    getSettings(), db.query('SELECT id,name,category,description,url,image_url,image_type,published FROM products ORDER BY id DESC'),
    db.query('SELECT * FROM enquiries ORDER BY id DESC LIMIT 100')
  ]);
  const section = ['website','seo','email','ads','products','inbox'].includes(req.query.section) ? req.query.section : 'website';
  const smtp = Boolean(createMailer(s));
  const hasSmtpPassword = Boolean(s.smtpPassword || env.SMTP_PASSWORD);
  s.smtpPassword = '';
  res.render('admin', { s, fields, groups, products, enquiries, section, saved: req.query.saved === '1', smtp, hasSmtpPassword });
});
app.post('/admin/settings', protect, async (req, res) => {
  const section = clean(req.body, 'section', 20);
  const sectionGroups = { website: 'Website content', seo: 'Search and sharing', email: 'Contact and email', ads: 'Advertising' };
  requireInput(Object.hasOwn(sectionGroups, section), 'Unknown settings section.');
  const rows = groups[sectionGroups[section]]
    .map(key => [key, clean(req.body, key, fields[key][2])])
    .filter(([key, value]) => !(key === 'smtpPassword' && !value));
  for (const [key, value] of rows) {
    if (['company','headline','title'].includes(key)) requireInput(value, `${fields[key][0]} is required.`);
    if (value && ['canonical','socialImage','admob','facebook','instagram','youtube','linkedin'].includes(key)) requireInput(web(value), `${fields[key][0]} needs a valid HTTP or HTTPS URL.`);
    if (value && key === 'whatsapp') requireInput(web(value) || /^\+?[\d\s()-]{7,20}$/.test(value), 'Enter a valid WhatsApp URL or phone number.');
    if (value && ['publicEmail','contactEmail','smtpFrom'].includes(key)) requireInput(email(value), 'Enter a valid email address.');
    if (value && key === 'smtpPort') requireInput(/^\d{1,5}$/.test(value), 'Enter a valid SMTP port number.');
    if (value && key === 'publisher') requireInput(/^ca-pub-\d{16}$/.test(value), 'Use an AdSense publisher ID in ca-pub- format.');
    if (value && key === 'adSlot') requireInput(/^\d{1,30}$/.test(value), 'Use a numeric AdSense slot ID.');
    if (value && key === 'adApp') requireInput(/^ca-app-pub-\d{16}~\d+$/.test(value), 'Enter a valid AdMob app ID.');
    if (value && key === 'adUnit') requireInput(/^ca-app-pub-\d{16}\/\d+$/.test(value), 'Enter a valid AdMob ad unit ID.');
  }
  await db.query('INSERT INTO settings (name,value) VALUES ? ON DUPLICATE KEY UPDATE value=VALUES(value)', [rows]);
  res.redirect(303, `/admin?section=${section}&saved=1`);
});
app.post('/admin/products', upload.single('image'), protect, async (req, res) => {
  const id = clean(req.body, 'id', 12);
  const name = clean(req.body, 'name', 120);
  const category = clean(req.body, 'category', 80);
  const description = clean(req.body, 'description', 2000);
  const url = clean(req.body, 'url', 2048);
  const imageUrl = clean(req.body, 'image_url', 2048);
  const published = req.body.published === 'on';
  requireInput(name && description && (!published || url), 'Enter a name and description. Published software also needs a demo URL.');
  requireInput((!url || web(url)) && (!imageUrl || web(imageUrl)), 'Use valid HTTP or HTTPS URLs.');
  const data = req.file?.buffer;
  let type = null;
  if (data) {
    if (data.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))) type = 'image/png';
    else if (data.subarray(0,3).equals(Buffer.from('ffd8ff','hex'))) type = 'image/jpeg';
    else if (data.toString('ascii',0,4) === 'RIFF' && data.toString('ascii',8,12) === 'WEBP') type = 'image/webp';
    requireInput(type, 'Upload a PNG, JPEG or WebP image.');
  }
  const values = [name, category, description, url, imageUrl, published];
  if (id) {
    requireInput(/^\d+$/.test(id), 'Invalid software ID.');
    const replace = data || req.body.removeImage === 'on';
    const [result] = await db.execute(`UPDATE products SET name=?,category=?,description=?,url=?,image_url=?,published=?${replace ? ',image_data=?,image_type=?' : ''} WHERE id=?`,
      [...values, ...(replace ? [data || null, type] : []), id]);
    if (!result.affectedRows) return res.sendStatus(404);
  } else {
    await db.execute('INSERT INTO products (name,category,description,url,image_url,published,image_data,image_type) VALUES (?,?,?,?,?,?,?,?)', [...values, data || null, type]);
  }
  res.redirect(303, '/admin?section=products&saved=1');
});
app.post('/admin/products/:id/delete', protect, async (req, res) => {
  await db.execute('DELETE FROM products WHERE id=?', [req.params.id]);
  res.redirect(303, '/admin?section=products&saved=1');
});
app.post('/admin/enquiries/:id/read', protect, async (req, res) => {
  requireInput(/^\d+$/.test(req.params.id), 'Invalid enquiry ID.');
  await db.execute('UPDATE enquiries SET is_read = NOT is_read WHERE id=?', [req.params.id]);
  res.redirect(303, '/admin?section=inbox&saved=1');
});
app.post('/admin/enquiries/:id/delete', protect, async (req, res) => {
  requireInput(/^\d+$/.test(req.params.id), 'Invalid enquiry ID.');
  await db.execute('DELETE FROM enquiries WHERE id=?', [req.params.id]);
  res.redirect(303, '/admin?section=inbox&saved=1');
});
app.post('/admin/logout', protect, async (req, res) => {
  await db.execute('DELETE FROM admin_sessions WHERE token=?', [digest(cookie(req))]);
  res.clearCookie('admin_session', { path: '/admin', secure: production, sameSite: 'strict', httpOnly: true });
  res.redirect(303, '/admin/login');
});
app.use((_req, res) => res.status(404).render('error', { message: 'Page not found.' }));
app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error instanceof multer.MulterError ? 400 : error.status || 500;
  if (status >= 500) console.error(error.code || error.name, error.message);
  res.status(status).render('error', { message: status >= 500 ? 'The website is temporarily unavailable.' : error.message });
});

async function start() {
  const sql = await readFile(path.join(__dirname, 'schema.sql'), 'utf8');
  for (const statement of sql.split(';').map(value => value.trim()).filter(Boolean)) await db.query(statement);
  try {
    await db.query('ALTER TABLE enquiries ADD COLUMN is_read BOOLEAN NOT NULL DEFAULT FALSE');
  } catch (error) {
    if (error.code !== 'ER_DUP_FIELDNAME') throw error;
  }
  app.listen(Number(env.PORT || 3000), () => console.log('1313 Software Developers is ready on port', env.PORT || 3000));
}
start().catch(error => { console.error('Startup failed:', error.code || error.message); process.exit(1); });
