// Stands in for Supabase and for Google's sign-in page during the tests. It
// answers the requests the app makes, using an in-memory Postgres with the
// real migrations (see database.ts). It only listens on this computer.

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Transaction } from '@electric-sql/pglite';
import { createDatabase } from './database.ts';
import { CAPTCHA_TOKEN, SUPABASE_URL } from './config.ts';

interface User {
    id: string;
    email: string | null;
    is_anonymous: boolean;
    created_at: string;
}

const db = await createDatabase();
const loginCodes = new Map<string, string>();
// Set by the tests through /test/behavior, per user so tests running at the
// same time don't get in each other's way.
const behaviors = new Map<string, { delay?: number; failing?: string }>();

const CORS = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*',
    'access-control-allow-methods': '*',
    'access-control-expose-headers': '*',
};

function send(res: ServerResponse, status: number, body?: unknown) {
    res.writeHead(status, { 'content-type': 'application/json', ...CORS });
    res.end(body === undefined ? undefined : JSON.stringify(body));
}

function sendAuthError(res: ServerResponse, status: number, code: string) {
    send(res, status, { code: status, error_code: code, msg: code });
}

function redirect(res: ServerResponse, to: string) {
    res.writeHead(302, { location: to, ...CORS });
    res.end();
}

async function findUser(column: 'id' | 'email', value: string) {
    const { rows } = await db.query<User>(`select id, email, is_anonymous, created_at from auth.users where ${column} = $1`, [value]);
    return rows[0];
}

function userBody(user: User) {
    return { ...user, email: user.email ?? '', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, identities: [] };
}

function session(user: User) {
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const claims = { sub: user.id, email: user.email ?? '', is_anonymous: user.is_anonymous, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 3600 };
    return {
        access_token: `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(claims)}.${Buffer.from('signature').toString('base64url')}`,
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: now + 3600,
        refresh_token: user.id,
        user: userBody(user),
    };
}

function userIdFrom(req: IncomingMessage): string | null {
    try {
        const payload = req.headers.authorization!.split('.')[1];
        return JSON.parse(Buffer.from(payload, 'base64url').toString()).sub;
    } catch {
        return null;
    }
}

// --- Google ---

function googlePage(params: URLSearchParams) {
    const hidden = ['redirect_to', 'link']
        .map((name) => `<input type="hidden" name="${name}" value="${params.get(name) ?? ''}">`)
        .join('');
    return `<!doctype html><title>Stand-in for Google</title><h1>Stand-in for Google</h1>
        <form action="/google/done">${hidden}
        <label>Email <input name="email"></label>
        <button>Continue</button><button name="cancel" value="yes">Cancel</button></form>`;
}

// `link` is the guest who's creating an account, empty for a normal login.
async function finishGoogle(res: ServerResponse, params: URLSearchParams) {
    const back = new URL(params.get('redirect_to')!);
    const email = params.get('email')!;
    const link = params.get('link');
    let user = await findUser('email', email);

    if (params.get('cancel')) {
        back.searchParams.set('error', 'access_denied');
    } else if (link && user) {
        back.searchParams.set('error', 'server_error');
        back.searchParams.set('error_code', 'identity_already_exists');
    } else {
        if (link) {
            await db.query('update auth.users set email = $1, is_anonymous = false where id = $2', [email, link]);
        } else if (!user) {
            await db.query('insert into auth.users (email) values ($1)', [email]);
        }
        user = await findUser('email', email);
        const code = randomUUID();
        loginCodes.set(code, user.id);
        back.searchParams.set('code', code);
    }
    redirect(res, back.href);
}

// --- Auth ---

async function handleAuth(req: IncomingMessage, res: ServerResponse, url: URL, body: string) {
    const userId = userIdFrom(req);
    switch (url.pathname.replace('/auth/v1/', '')) {
        case 'signup': {
            if (JSON.parse(body).gotrue_meta_security?.captcha_token !== CAPTCHA_TOKEN) {
                return sendAuthError(res, 400, 'captcha_failed');
            }
            try {
                const { rows } = await db.query<User>('insert into auth.users (is_anonymous) values (true) returning id, email, is_anonymous, created_at');
                return send(res, 200, session(rows[0]));
            } catch {
                return sendAuthError(res, 500, 'unexpected_failure');
            }
        }
        case 'user': {
            const user = userId && (await findUser('id', userId));
            return user ? send(res, 200, userBody(user)) : sendAuthError(res, 403, 'user_not_found');
        }
        case 'token': {
            const { auth_code, refresh_token } = JSON.parse(body);
            const id = auth_code ? loginCodes.get(auth_code) : refresh_token;
            // Each code works once.
            loginCodes.delete(auth_code);
            const user = id && (await findUser('id', id));
            return user ? send(res, 200, session(user)) : sendAuthError(res, 400, 'bad_code_verifier');
        }
        case 'logout':
            return send(res, 204);
        case 'authorize':
            return redirect(res, `/google?${url.searchParams}`);
        case 'user/identities/authorize': {
            const params = new URLSearchParams({ redirect_to: url.searchParams.get('redirect_to')!, link: userId! });
            return send(res, 200, { url: `${SUPABASE_URL}/google?${params}` });
        }
    }
    throw new Error(`The fake Supabase doesn't know ${req.method} ${url.pathname}`);
}

// --- Tables and functions ---

const NAME = /^[a-z_]+$/;

function safeName(name: string) {
    if (!NAME.test(name)) throw new Error(`Unexpected name in a request: ${name}`);
    return `"${name}"`;
}

// Turns the address of a request into SQL. Only knows the filters the app
// uses, and complains about any other instead of quietly ignoring it.
function readFilters(params: URLSearchParams) {
    const values: unknown[] = [];
    const conditions: string[] = [];
    let order = '';
    let page = '';
    for (const [key, value] of params) {
        if (['select', 'columns', 'on_conflict'].includes(key)) continue;
        if (key === 'order') {
            const columns = value.split(',').map((part) => part.split('.'));
            order = ` order by ${columns.map(([column, direction]) => `${safeName(column)} ${direction === 'desc' ? 'desc' : 'asc'}`)}`;
        } else if (key === 'limit' || key === 'offset') {
            page += ` ${key} ${Number(value)}`;
        } else if (value.startsWith('eq.')) {
            values.push(value.slice(3));
            conditions.push(`${safeName(key)}::text = $${values.length}`);
        } else if (value.startsWith('in.(')) {
            values.push(value.slice(4, -1).split(',').map((item) => item.replaceAll('"', '')));
            conditions.push(`${safeName(key)}::text = any ($${values.length}::text[])`);
        } else {
            throw new Error(`The fake Supabase doesn't know the filter ${key}=${value}`);
        }
    }
    return { values, where: conditions.length ? ` where ${conditions.join(' and ')}` : '', order, page };
}

async function runTableRequest(tx: Transaction, method: string, table: string, params: URLSearchParams, body: string) {
    const target = `public.${safeName(table)}`;
    const { values, where, order, page } = readFilters(params);
    let sql: string;

    if (method === 'GET') {
        // Never more than 1,000 rows at once, like the real one.
        sql = `select * from (select * from ${target}${where}${order}${page}) page limit 1000`;
    } else if (method === 'DELETE') {
        sql = `delete from ${target}${where} returning *`;
    } else {
        const rows = [JSON.parse(body)].flat();
        const columns = Object.keys(rows[0]).map(safeName);
        values.push(JSON.stringify(rows));
        const source = `json_populate_recordset(null::${target}, $${values.length}::json)`;
        if (method === 'PATCH') {
            sql = `update ${target} set (${columns}) = (select ${columns} from ${source})${where} returning *`;
        } else {
            const conflict = params.get('on_conflict');
            const upsert = conflict
                ? ` on conflict (${conflict.split(',').map(safeName)}) do update set ${columns.map((c) => `${c} = excluded.${c}`)}`
                : '';
            sql = `insert into ${target} (${columns}) select ${columns} from ${source}${upsert} returning *`;
        }
    }
    // Postgres makes the JSON, so dates and numbers look like Supabase's.
    const wrapped = method === 'GET'
        ? `select coalesce(json_agg(r), '[]') as data from (${sql}) r`
        : `with r as (${sql}) select coalesce(json_agg(r), '[]') as data from r`;
    return (await tx.query<{ data: unknown[] }>(wrapped, values)).rows[0].data;
}

async function handleRest(req: IncomingMessage, res: ServerResponse, url: URL, body: string) {
    const userId = userIdFrom(req);
    const behavior = behaviors.get(userId ?? '');
    const name = url.pathname.replace('/rest/v1/', '').replace('rpc/', '');
    const isFunction = url.pathname.includes('/rpc/');
    if (behavior?.delay) await sleep(behavior.delay);
    if (behavior?.failing === name && req.method !== 'GET') {
        return send(res, 400, { code: 'P0001', message: 'made_to_fail_by_a_test' });
    }

    let data: unknown;
    try {
        data = await db.transaction(async (tx) => {
            await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId })]);
            await tx.exec(`set local role ${userId ? 'authenticated' : 'anon'}`);
            if (!isFunction) return runTableRequest(tx, req.method!, name, url.searchParams, body);
            const args = Object.entries(JSON.parse(body || '{}'));
            const list = args.map(([arg], i) => `${safeName(arg)} => $${i + 1}`);
            const { rows } = await tx.query<{ data: unknown }>(`select public.${safeName(name)}(${list}) as data`, args.map(([, value]) => value));
            return rows[0].data;
        });
    } catch (error) {
        const { code, message } = error as { code?: string; message: string };
        if (!code) throw error;
        return send(res, 400, { code, message });
    }

    const wantsOne = req.headers.accept?.includes('vnd.pgrst.object');
    if (wantsOne && Array.isArray(data)) {
        if (data.length !== 1) return send(res, 406, { code: 'PGRST116', message: 'Not exactly one row' });
        data = data[0];
    }
    const wantsRows = req.method === 'GET' || isFunction || req.headers.prefer?.includes('return=representation');
    return wantsRows ? send(res, 200, data) : send(res, 204);
}

// --- For the tests themselves ---

async function handleTest(res: ServerResponse, url: URL, body: string) {
    const input = JSON.parse(body);
    if (url.pathname === '/test/behavior') {
        behaviors.set(input.userId, input.behavior);
        return send(res, 200, {});
    }
    return send(res, 200, (await db.query(input.sql, input.values)).rows);
}

createServer(async (req, res) => {
    const url = new URL(req.url!, SUPABASE_URL);
    let body = '';
    for await (const chunk of req) body += chunk;

    try {
        if (req.method === 'OPTIONS') return send(res, 204);
        if (url.pathname.startsWith('/auth/v1/')) return await handleAuth(req, res, url, body);
        if (url.pathname.startsWith('/rest/v1/')) return await handleRest(req, res, url, body);
        if (url.pathname.startsWith('/test/')) return await handleTest(res, url, body);
        if (url.pathname === '/google/done') return await finishGoogle(res, url.searchParams);
        if (url.pathname === '/google') {
            res.writeHead(200, { 'content-type': 'text/html' });
            return res.end(googlePage(url.searchParams));
        }
        // PostHog is pointed here as well, and gets an empty answer.
        send(res, 200, {});
    } catch (error) {
        console.error(error);
        send(res, 500, { code: 'fake_supabase', message: String(error) });
    }
}).listen(Number(new URL(SUPABASE_URL).port), '127.0.0.1');
