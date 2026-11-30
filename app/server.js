import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:https';
import { isIPv4 } from 'node:net';
import { fileURLToPath } from 'node:url';
import express from 'express';
import pg from 'pg';

const env = process.env;
const origin = new URL(env.FOREVER_ORIGIN);
const loopback = ['localhost', '127.0.0.1'].includes(origin.hostname);
if (env.FOREVER_ORIGIN !== origin.origin || (origin.protocol !== 'https:' && !(loopback && origin.protocol === 'http:'))) {
  throw new Error('FOREVER_ORIGIN должен быть точным HTTPS-адресом или локальным origin.');
}
const bind = env.FOREVER_BIND || '127.0.0.1';
if (origin.protocol === 'http:' && bind !== '127.0.0.1') throw new Error('Для внешнего доступа нужен HTTPS.');
const certPath = env.FOREVER_TLS_CERT;
const keyPath = env.FOREVER_TLS_KEY;
if (Boolean(certPath) !== Boolean(keyPath) || (certPath && origin.protocol !== 'https:')) {
  throw new Error('Для прямого HTTPS укажи пути к сертификату и ключу.');
}
const codes = [env.FOREVER_CODE_1, env.FOREVER_CODE_2];
if (codes.some(code => !code || !/^[a-zA-Z0-9_-]{32,128}$/.test(code)) || codes[0] === codes[1]) {
  throw new Error('Задай два разных случайных кода FOREVER_CODE_1 и FOREVER_CODE_2.');
}
if (!env.DATABASE_URL && env.PGDATABASE !== 'forever_chat') {
  throw new Error('Укажи отдельную тестовую базу Forever.');
}

const sha = value => createHash('sha256').update(value).digest();
const codeHashes = codes.map(sha);
// A shared PIN is only for this Mac and its direct, private Wi-Fi test address.
const privateLan = certPath && origin.hostname === bind && isIPv4(bind) &&
  /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2[0-9]|3[01])\.)/.test(bind);
const testPin = env.FOREVER_TEST_PIN;
if (testPin !== undefined && (!/^\d{4}$/.test(testPin) || (origin.protocol !== 'http:' && !privateLan))) {
  throw new Error('Общий тестовый PIN доступен только на Mac или по прямому HTTPS в локальной сети.');
}
const testPinHash = testPin && sha(testPin);
const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 5, connectionTimeoutMillis: 5000 });
pool.on('error', () => console.error('Соединение с БД прервано.'));
try {
  await pool.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
} catch {
  throw new Error('Не удалось подготовить базу Forever.');
}

const app = express();
app.disable('x-powered-by');
const secure = origin.protocol === 'https:';
const cookie = secure ? '__Host-forever' : 'forever_local';
const cookieOptions = { httpOnly: true, secure, sameSite: 'strict', path: '/' };
const sessionAge = 7 * 86400000;
let failedLogins = 0;
let loginWindowEnds = 0;
const messageColumns = 'position, author, operation, body, created_at';
const validSession = 'session_hash=$1 AND expires_at > now()';
const bad = (res, status, error) => res.status(status).json({ error });

app.use((req, res, next) => {
  res.set({
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex, nofollow',
    'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; object-src 'none'",
  });
  if (req.get('host') !== origin.host) return res.sendStatus(403);
  next();
});
app.use('/api', (req, res, next) => {
  if (req.method === 'POST' && (req.get('origin') !== origin.origin || !req.is('application/json'))) {
    return bad(res, 403, 'Запрос отклонён.');
  }
  next();
}, express.json({ limit: '16kb' }));

app.post('/api/login', async (req, res) => {
  if (Date.now() >= loginWindowEnds) {
    loginWindowEnds = Date.now() + 60000;
    failedLogins = 0;
  }
  if (failedLogins >= 30) return bad(res, 429, 'Слишком много попыток. Попробуй через минуту.');
  const member = req.body?.member;
  if (member !== 1 && member !== 2) return bad(res, 400, 'Выбери аккаунт.');
  const supplied = sha(typeof req.body?.code === 'string' ? req.body.code : '');
  if (!timingSafeEqual(testPinHash || codeHashes[member - 1], supplied)) {
    failedLogins++;
    return bad(res, 401, 'Проверь код входа.');
  }
  const token = randomBytes(32).toString('base64url');
  await pool.query("UPDATE home_members SET session_hash=$1, expires_at=now()+interval '7 days' WHERE id=$2",
    [sha(token), member]);
  res.cookie(cookie, token, { ...cookieOptions, maxAge: sessionAge }).json({ member });
});

app.use('/api', async (req, res, next) => {
  const match = (req.get('cookie') || '').split(/;\s*/).find(value => value.startsWith(cookie + '='));
  const token = match?.slice(cookie.length + 1);
  if (!token || !/^[a-zA-Z0-9_-]{43}$/.test(token)) return bad(res, 401, 'Войди по своему коду.');
  req.sessionHash = sha(token);
  const result = await pool.query(`SELECT id FROM home_members WHERE ${validSession}`, [req.sessionHash]);
  if (!result.rowCount) return bad(res, 401, 'Войди по своему коду.');
  req.member = result.rows[0].id;
  next();
});

app.get('/api/session', (req, res) => res.json({ member: req.member }));
app.post('/api/logout', async (req, res) => {
  await pool.query(`UPDATE home_members SET session_hash=NULL, expires_at=NULL WHERE ${validSession}`, [req.sessionHash]);
  res.clearCookie(cookie, cookieOptions).json({ ok: true });
});

app.get('/api/messages', async (req, res) => {
  const { after, before } = req.query;
  if (after === undefined && before === undefined) {
    const { rows } = await pool.query(`SELECT ${messageColumns} FROM home_messages ORDER BY position DESC LIMIT 50`);
    return res.json({ messages: rows.reverse() });
  }
  const cursor = after ?? before;
  if ((after !== undefined && before !== undefined) || typeof cursor !== 'string' ||
      !/^\d{1,10}$/.test(cursor) || Number(cursor) > 2147483647) {
    return bad(res, 400, 'Не удалось прочитать позицию переписки.');
  }
  const query = before === undefined ?
    `SELECT ${messageColumns} FROM home_messages WHERE position > $1 ORDER BY position LIMIT 50` :
    `SELECT ${messageColumns} FROM home_messages WHERE position < $1 ORDER BY position DESC LIMIT 50`;
  const { rows } = await pool.query(query, [Number(cursor)]);
  if (before !== undefined) rows.reverse();
  res.json({ messages: rows });
});

app.post('/api/messages', async (req, res) => {
  const { operation, body } = req.body ?? {};
  const message = typeof body === 'string' ? body.trim() : '';
  if (typeof operation !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(operation) ||
      !message || message.length > 2000 || message.includes('\u0000')) {
    return bad(res, 400, 'Введи сообщение длиной до 2000 символов.');
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Keep the lock until COMMIT so a reader can advance past every visible position safely.
    await client.query('SELECT position FROM home_conversation WHERE id FOR UPDATE');
    const session = await client.query(`SELECT id FROM home_members WHERE ${validSession} FOR SHARE`, [req.sessionHash]);
    if (!session.rowCount) {
      await client.query('ROLLBACK');
      return bad(res, 401, 'Войди по своему коду.');
    }
    const previous = await client.query(`SELECT ${messageColumns} FROM home_messages WHERE author=$1 AND operation=$2`,
      [req.member, operation]);
    if (previous.rowCount) {
      await client.query('COMMIT');
      return previous.rows[0].body === message ? res.json(previous.rows[0]) :
        bad(res, 409, 'Текст этой попытки уже был сохранён.');
    }
    const counter = await client.query('UPDATE home_conversation SET position=position+1 WHERE id RETURNING position');
    const saved = await client.query(`INSERT INTO home_messages (position, author, operation, body)
      VALUES ($1, $2, $3, $4) RETURNING ${messageColumns}`, [counter.rows[0].position, req.member, operation, message]);
    await client.query('COMMIT');
    res.status(201).json(saved.rows[0]);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
});

app.use('/api', (_req, res) => bad(res, 404, 'Запрос не найден.'));
app.use(express.static(fileURLToPath(new URL('./public/', import.meta.url)), { cacheControl: false, dotfiles: 'deny' }));
app.use((_req, res) => res.sendStatus(404));
app.use((error, _req, res, _next) => {
  if (error.status === 413) return bad(res, 413, 'Сообщение слишком длинное.');
  if (error.status === 400) return bad(res, 400, 'Проверь формат запроса.');
  bad(res, 503, 'Дом пока недоступен. Попробуй ещё раз.');
});

const port = Number(env.PORT || origin.port || 4180);
const onListen = () => console.log('Forever готов.');
const server = certPath ?
  createServer({ cert: await readFile(certPath), key: await readFile(keyPath) }, app).listen(port, bind, onListen) :
  app.listen(port, bind, onListen);
process.on('SIGTERM', () => server.close(() => pool.end()));
