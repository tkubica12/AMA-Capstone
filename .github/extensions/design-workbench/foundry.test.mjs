import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { cliToken, DEFAULT_SETTINGS, FoundryError, FoundryProvider, inspectPng, validateSettings } from './foundry.mjs';

const CONFIG_KEYS = [
    'FOUNDRY_ENDPOINT', 'FOUNDRY_IMAGE_DEPLOYMENT', 'FOUNDRY_IMAGE_SIZE', 'FOUNDRY_IMAGE_QUALITY',
    'FOUNDRY_TENANT_ID', 'AZURE_TENANT_ID',
];
const originalEnv = Object.fromEntries(CONFIG_KEYS.map((key) => [key, process.env[key]]));
for (const key of CONFIG_KEYS) delete process.env[key];
process.on('exit', () => {
    for (const [key, value] of Object.entries(originalEnv)) {
        if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
});

function chunk(type, bytes) {
    const buffer = Buffer.alloc(bytes.length + 12);
    buffer.writeUInt32BE(bytes.length);
    buffer.write(type, 4);
    bytes.copy(buffer, 8);
    let crc = 0xffffffff;
    for (const byte of buffer.subarray(4, -4)) {
        crc ^= byte;
        for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    buffer.writeUInt32BE((crc ^ 0xffffffff) >>> 0, buffer.length - 4);
    return buffer;
}

function png(width = 1024, height = 1024) {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width);
    header.writeUInt32BE(height, 4);
    header[8] = 8;
    header[9] = 6;
    return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
        chunk('IDAT', deflateSync(Buffer.alloc((width * 4 + 1) * height))), chunk('IEND', Buffer.alloc(0)),
    ]);
}

const image = png();
const settings = { size: '1024x1024' };
const token = 'test-token-that-must-not-be-stored';

test('CLI token acquisition allows bounded slow startup without changing its audience or tenant', async () => {
    const tenant = '11111111-1111-1111-1111-111111111111';
    const acquired = await cliToken({ tenantId: tenant }, async (_file, args, options) => {
        assert.equal(options.timeout, 180000);
        assert.equal(options.maxBuffer, 256 * 1024);
        assert.match(args.join(' '), /--resource https:\/\/ai\.azure\.com/);
        assert.equal(args.join(' ').includes(tenant), false);
        return { stdout: JSON.stringify({ tenant, accessToken: token }) };
    });
    assert.equal(acquired, token);
    await assert.rejects(cliToken({ tenantId: tenant }, async () => ({
        stdout: JSON.stringify({ tenant: '22222222-2222-2222-2222-222222222222', accessToken: token }),
    })), { type: 'tenant_mismatch' });
});

test('CLI timeout and authentication failures are distinct and never expose CLI output', async () => {
    for (const failure of [
        { killed: true, code: 'ETIMEDOUT', type: 'authentication_timeout' },
        { killed: true, code: null, type: 'authentication_timeout' },
        { killed: true, code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER', type: 'authentication_failed' },
        { killed: false, code: 1, type: 'authentication_failed' },
    ]) {
        await assert.rejects(cliToken({ tenantId: null }, async () => {
            throw Object.assign(new Error(token), failure, { stdout: token, stderr: token });
        }), error => error.type === failure.type && !error.message.includes(token));
    }
    await assert.rejects(cliToken({ tenantId: null }, async () => ({ stdout: token })),
        error => error.type === 'authentication_failed' && !error.message.includes(token));
});

async function rootFixture(t, env = '') {
    const root = path.resolve('.github', 'extensions', 'design-workbench', '.test-artifacts', `foundry-${randomUUID()}`);
    await mkdir(root, { recursive: true });
    if (env) await writeFile(path.join(root, '.env'), env);
    t.after(() => rm(root, { recursive: true, force: true }));
    return root;
}

function imageResponse(buffer = image, options = {}) {
    return Response.json({
        data: [{ b64_json: buffer.toString('base64') }],
        usage: { input_tokens: 7, output_tokens: 11, secret: token, input_tokens_details: { image_tokens: 4 } },
    }, { headers: { 'x-request-id': 'request-123' }, ...options });
}

test('defaults and allowlisted dotenv settings, process overrides, no tokens in settings', async (t) => {
    const root = await rootFixture(t, 'FOUNDRY_IMAGE_SIZE="1536x1024"\nFOUNDRY_IMAGE_QUALITY=high\nSECRET=never-export-me\n');
    const fromFile = new FoundryProvider({ root, tokenProvider: async () => token });
    assert.equal(fromFile.settings.size, '1536x1024');
    assert.equal(fromFile.settings.quality, 'high');
    assert.equal(fromFile.settings.deployment, DEFAULT_SETTINGS.deployment);
    process.env.FOUNDRY_IMAGE_QUALITY = 'max';
    try {
        const provider = new FoundryProvider({ root });
        const snapshot = provider.settings;
        snapshot.quality = 'low';
        assert.equal(provider.settings.quality, 'max');
        assert.equal(JSON.stringify(provider.settings).includes('SECRET'), false);
        assert.equal(provider.settings.endpoint, DEFAULT_SETTINGS.endpoint);
    } finally { delete process.env.FOUNDRY_IMAGE_QUALITY; }
});

test('Azure endpoint allowlist rejects credentials, redirects via config, paths, ports, queries, and lookalikes', () => {
    for (const endpoint of [
        'http://demo.openai.azure.com', 'https://demo.openai.azure.com.evil.example',
        'https://openai.azure.com', 'https://user:password@demo.openai.azure.com',
        'https://demo.openai.azure.com?api-key=secret', 'https://demo.openai.azure.com/#secret',
        'https://demo.openai.azure.com:1234', 'https://demo.services.ai.azure.com/unrelated',
        'https://localhost/openai/v1', 'file:///C:/token', 'https://demo.openai.azure.com\\@evil.example',
    ]) assert.throws(() => validateSettings({ endpoint }), { type: 'invalid_configuration' }, endpoint);
    assert.equal(validateSettings({ endpoint: 'https://demo.openai.azure.com/' }).endpoint, 'https://demo.openai.azure.com/openai/v1');
    assert.equal(validateSettings({ endpoint: 'https://demo.services.ai.azure.com/openai/v1/' }).endpoint, 'https://demo.services.ai.azure.com/openai/v1');
});

test('explicit dimensions, model and max quality are never downgraded', () => {
    const valid = validateSettings({});
    assert.equal(valid.size, '3840x2160');
    assert.equal(valid.quality, 'max');
    for (const size of ['auto', '1025x1024', '4096x2160', '3840x3840', '512x512', '3840x512', '1024x640']) {
        assert.throws(() => validateSettings({ size }), { type: 'invalid_configuration' });
    }
    assert.throws(() => validateSettings({ tenantId: 'tenant && whoami' }), { type: 'invalid_configuration' });
    assert.throws(() => validateSettings({ deployment: 'model";whoami' }), { type: 'invalid_configuration' });
    assert.throws(() => validateSettings({ n: 5 }), { type: 'invalid_configuration' });
    assert.throws(() => validateSettings({ input_fidelity: 'high' }), { type: 'invalid_configuration' });
});

test('provider resolves user round choices locally and sends their deployment name verbatim', async (t) => {
    const root = await rootFixture(t);
    let tokens = 0;
    let requests = 0;
    const provider = new FoundryProvider({
        root,
        tokenProvider: async () => { tokens++; return token; },
        fetchImpl: async (_url, request) => {
            requests++;
            const body = JSON.parse(request.body);
            assert.equal(body.model, 'my-user-selected-model');
            assert.equal(body.size, '1024x1024');
            assert.equal(body.quality, 'high');
            return imageResponse();
        },
    });
    const defaults = provider.settings;
    const chosen = provider.resolveSettings({ model: 'my-user-selected-model', size: '1024x1024', quality: 'high' });
    assert.deepEqual(chosen, { ...defaults, deployment: 'my-user-selected-model', size: '1024x1024', quality: 'high' });
    assert.deepEqual(provider.resolveSettings({ model: 'model-only' }), { ...defaults, deployment: 'model-only' });
    assert.deepEqual(provider.resolveSettings({}), defaults);
    assert.deepEqual(provider.settings, defaults);
    assert.equal(tokens, 0);
    assert.equal(requests, 0);
    assert.throws(() => provider.resolveSettings({ endpoint: 'https://other.openai.azure.com' }), { type: 'invalid_configuration' });
    assert.throws(() => provider.resolveSettings({ auth: 'api-key' }), { type: 'invalid_configuration' });
    assert.equal(tokens, 0);
    await provider.generate({ prompt: 'Render the explicitly chosen model', settings: chosen });
    assert.equal(requests, 1);
    assert.equal(tokens, 1);
    assert.deepEqual(provider.settings, defaults);
});

test('preflight only lists models with Entra bearer and distinguishes unsupported from denied', async (t) => {
    const root = await rootFixture(t);
    let calls = 0;
    const provider = new FoundryProvider({
        root,
        tokenProvider: async (request) => {
            assert.equal(request.resource, 'https://ai.azure.com');
            assert.equal(request.scope, 'https://ai.azure.com/.default');
            return token;
        },
        fetchImpl: async (url, request) => {
            calls++;
            assert.equal(url, `${DEFAULT_SETTINGS.endpoint}/models`);
            assert.equal(request.method, 'GET');
            assert.equal(request.redirect, 'error');
            assert.equal(request.headers.Authorization, `Bearer ${token}`);
            assert.equal(request.body, undefined);
            return Response.json({ data: [{ id: DEFAULT_SETTINGS.deployment }] });
        },
    });
    assert.equal((await provider.preflight()).ok, true);
    assert.equal(calls, 1);
    for (const status of [404, 405, 501]) {
        const unsupported = new FoundryProvider({ root, tokenProvider: async () => token, fetchImpl: async () => new Response('', { status }) });
        const result = await unsupported.preflight();
        assert.equal(result.listing, 'unsupported');
        assert.equal(result.model, 'unverified');
        assert.equal(result.auth, 'token-acquired');
        assert.equal(result.ok, false);
    }
    for (const status of [401, 403]) {
        const denied = new FoundryProvider({ root, tokenProvider: async () => token, fetchImpl: async () => new Response(token, { status }) });
        await assert.rejects(denied.preflight(), (error) => error.type === 'access_denied' && error.status === status && !error.message.includes(token));
    }
    const missing = new FoundryProvider({ root, tokenProvider: async () => token, fetchImpl: async () => Response.json({ data: [] }) });
    assert.equal((await missing.preflight()).model, 'not-listed');
});

test('generation uses one exact paid POST, PNG and max quality, and sanitizes usage', async (t) => {
    const root = await rootFixture(t);
    let calls = 0;
    const provider = new FoundryProvider({
        root, tokenProvider: async () => ({ token }),
        fetchImpl: async (url, request) => {
            calls++;
            assert.equal(url, `${DEFAULT_SETTINGS.endpoint}/images/generations?api-version=preview`);
            assert.equal(request.method, 'POST');
            assert.equal(request.redirect, 'error');
            assert.deepEqual(JSON.parse(request.body), {
                model: DEFAULT_SETTINGS.deployment, prompt: 'A deliberate blue atrium', n: 1,
                size: '1024x1024', quality: 'max', output_format: 'png',
            });
            assert.equal(request.signal.aborted, false);
            return imageResponse();
        },
    });
    const result = await provider.generate({ prompt: 'A deliberate blue atrium', settings });
    assert.equal(result.extension, 'png');
    assert.deepEqual(result.buffer, image);
    assert.equal(result.usage.output_tokens, 11);
    assert.equal(result.usage.secret, undefined);
    assert.equal(result.requestId, 'request-123');
    assert.equal(calls, 1);
});

test('reference edits use multipart image arrays without guessed input fidelity', async (t) => {
    const root = await rootFixture(t);
    const reference = path.join(root, 'reference.png');
    await writeFile(reference, image);
    const provider = new FoundryProvider({
        root, tokenProvider: async () => token,
        fetchImpl: async (url, request) => {
            assert.equal(url, `${DEFAULT_SETTINGS.endpoint}/images/edits?api-version=preview`);
            assert.ok(request.body instanceof FormData);
            assert.equal(request.headers['Content-Type'], undefined);
            assert.equal(request.body.get('quality'), 'max');
            assert.equal(request.body.get('n'), '1');
            assert.equal(request.body.get('output_format'), 'png');
            assert.equal(request.body.has('input_fidelity'), false);
            const files = request.body.getAll('image[]');
            assert.equal(files.length, 1);
            assert.equal(files[0].type, 'image/png');
            assert.deepEqual(Buffer.from(await files[0].arrayBuffer()), image);
            assert.equal(files[0].name, 'reference-1.png');
            return imageResponse();
        },
    });
    await provider.generate({ prompt: 'Preserve this atrium, change the lighting', references: [reference], settings });
    await assert.rejects(provider.generate({ prompt: 'Invalid ref', references: [path.resolve(root, '..', 'outside.png')], settings }), { type: 'invalid_reference' });
    await assert.rejects(provider.generate({ prompt: 'Invalid ref', references: ['relative.png'], settings }), { type: 'invalid_reference' });
    await assert.rejects(provider.generate({ prompt: 'Invalid ref', references: [reference, reference], settings }), { type: 'invalid_reference' });
});

test('paid request network failures, redirects, and server errors expose safe unknown outcomes without retries', async (t) => {
    const root = await rootFixture(t);
    for (const behavior of [
        async () => { throw new Error(`timeout leaked ${token}`); },
        async () => { throw new TypeError(`redirect to evil.example with ${token}`); },
        async () => new Response(token, { status: 500 }),
    ]) {
        let calls = 0;
        const provider = new FoundryProvider({
            root, tokenProvider: async () => token, fetchImpl: async () => { calls++; return behavior(); },
        });
        await assert.rejects(provider.generate({ prompt: 'No retries', settings }), (error) => {
            assert.equal(error.unknownOutcome, true);
            assert.equal(JSON.stringify(error).includes(token), false);
            assert.equal(error.message.includes(token), false);
            return true;
        });
        assert.equal(calls, 1);
    }
    const rejected = new FoundryProvider({ root, tokenProvider: async () => token, fetchImpl: async () => new Response(token, { status: 429 }) });
    await assert.rejects(rejected.generate({ prompt: 'No retries', settings }), { type: 'rate_limited', unknownOutcome: false, status: 429 });
});

test('malformed, oversized, interrupted, wrong-dimension and non-PNG responses are bounded and never fetched as URLs', async (t) => {
    const root = await rootFixture(t);
    const responses = [
        () => Response.json({ data: [{ url: 'https://evil.example/image.png' }] }),
        () => Response.json({ data: [{ b64_json: image.toString('base64') }, { b64_json: image.toString('base64') }] }),
        () => Response.json({ data: [{ b64_json: 'not base64' }] }),
        () => imageResponse(Buffer.from('not a png')),
        () => imageResponse(png(1536, 1024)),
        () => new Response('{}', { headers: { 'Content-Length': String(61 * 1024 * 1024) } }),
        () => new Response('not json'),
        () => new Response(new ReadableStream({ start(controller) { controller.error(new Error(token)); } })),
    ];
    for (const response of responses) {
        let calls = 0;
        const provider = new FoundryProvider({
            root, tokenProvider: async () => token, fetchImpl: async () => { calls++; return response(); },
        });
        await assert.rejects(provider.generate({ prompt: 'Strict format', settings }), (error) => error instanceof FoundryError && error.unknownOutcome && !error.message.includes(token));
        assert.equal(calls, 1);
    }
    const truncated = image.subarray(0, -8);
    assert.throws(() => inspectPng(truncated, '1024x1024'), { type: 'invalid_image' });
});

test('authentication errors are sanitized before any paid request', async (t) => {
    const root = await rootFixture(t);
    let called = false;
    const provider = new FoundryProvider({
        root, tokenProvider: async () => { throw new Error(token); },
        fetchImpl: async () => { called = true; return imageResponse(); },
    });
    await assert.rejects(provider.generate({ prompt: 'Auth first', settings }), (error) => error.type === 'authentication_failed' && !error.message.includes(token));
    assert.equal(called, false);
});

test('configuration and settings never acquire Entra credentials; configuration errors are safe', async (t) => {
    const root = await rootFixture(t, 'FOUNDRY_IMAGE_SIZE=1024x1024\nFOUNDRY_IMAGE_QUALITY=max\n');
    let tokenCalls = 0;
    let fetchCalls = 0;
    const options = {
        root,
        tokenProvider: async () => { tokenCalls++; throw new Error(token); },
        fetchImpl: async () => { fetchCalls++; return imageResponse(); },
    };
    const provider = new FoundryProvider(options);
    assert.equal(provider.settings.quality, 'max');
    assert.equal(provider.settings.size, '1024x1024');
    assert.equal(tokenCalls, 0);
    assert.equal(fetchCalls, 0);
    await assert.rejects(provider.preflight(), { type: 'authentication_failed' });
    assert.equal(tokenCalls, 1);
    assert.equal(fetchCalls, 0);
    await writeFile(path.join(root, '.env'), `FOUNDRY_ENDPOINT=https://user:${token}@demo.openai.azure.com\n`);
    assert.throws(() => new FoundryProvider(options), (error) => {
        assert.equal(error.type, 'invalid_configuration');
        assert.equal(error.message.includes(token), false);
        assert.equal(JSON.stringify(error).includes(token), false);
        return true;
    });
    assert.equal(tokenCalls, 1);
    await rm(path.join(root, '.env'));
    await mkdir(path.join(root, '.env'));
    assert.throws(() => new FoundryProvider(options), { type: 'invalid_configuration' });
    assert.equal(tokenCalls, 1);
});
