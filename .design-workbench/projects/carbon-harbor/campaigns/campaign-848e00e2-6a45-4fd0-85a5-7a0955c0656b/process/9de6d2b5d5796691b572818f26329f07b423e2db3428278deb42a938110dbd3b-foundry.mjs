import { execFile } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { open, realpath } from 'node:fs/promises';
import path from 'node:path';
import { parseEnv, promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const MIB = 1024 * 1024;
const MAX_IMAGE_BYTES = 40 * MIB;
const MAX_INPUT_BYTES = 80 * MIB;
const MAX_RESPONSE_BYTES = 60 * MIB;
const TOKEN_RESOURCE = 'https://ai.azure.com';
// Microsoft Learn v1 image reference documents both /images routes with
// api-version=preview and the Entra scope https://ai.azure.com/.default:
// https://learn.microsoft.com/azure/foundry/openai/reference-preview-latest
// Sunburst max quality and experimental 4K sizing:
// https://learn.microsoft.com/azure/foundry/openai/how-to/dall-e
const TOKEN_COMMAND = 'az account get-access-token --resource https://ai.azure.com --output json --only-show-errors';
const CLI_TOKEN_TIMEOUT_MS = 180000;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENV_KEYS = [
    'FOUNDRY_ENDPOINT', 'FOUNDRY_IMAGE_DEPLOYMENT', 'FOUNDRY_IMAGE_SIZE',
    'FOUNDRY_IMAGE_QUALITY', 'FOUNDRY_TENANT_ID', 'AZURE_TENANT_ID',
];

export const DEFAULT_SETTINGS = Object.freeze({
    endpoint: 'https://tomaskubica-foundry-resource.services.ai.azure.com/openai/v1',
    deployment: 'gpt-image-2.5-sunburst',
    size: '3840x2160',
    quality: 'max',
    outputFormat: 'png',
    n: 1,
    auth: 'azure-cli',
    tenantId: null,
    apiVersion: 'preview',
});

export class FoundryError extends Error {
    constructor(type, message, { status = 0, unknownOutcome = false, requestId = null } = {}) {
        super(message);
        this.name = 'FoundryError';
        this.type = type;
        this.code = type;
        this.status = status;
        this.unknownOutcome = unknownOutcome;
        this.requestId = requestId;
    }
}

function invalid(message) {
    throw new FoundryError('invalid_configuration', message);
}

export function validateSettings(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) invalid('Image settings must be an object.');
    const allowed = new Set(Object.keys(DEFAULT_SETTINGS));
    if (Object.keys(input).some((key) => !allowed.has(key))) invalid('Unsupported image setting.');
    const settings = { ...DEFAULT_SETTINGS, ...input };
    let endpoint;
    try { endpoint = new URL(settings.endpoint); } catch { invalid('Foundry endpoint is not a valid URL.'); }
    if (typeof settings.endpoint !== 'string' || /[\\\s]/.test(settings.endpoint)
        || endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search
        || endpoint.hash || endpoint.port || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.(?:services\.ai|openai)\.azure\.com$/i.test(endpoint.hostname)
        || !['', '/', '/openai/v1', '/openai/v1/'].includes(endpoint.pathname)) {
        invalid('Use an HTTPS Azure resource endpoint ending in /openai/v1, without credentials, port, query, or fragment.');
    }
    settings.endpoint = `${endpoint.origin}/openai/v1`;
    if (typeof settings.deployment !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(settings.deployment)) {
        invalid('Image deployment must be a simple Azure deployment name.');
    }
    const match = typeof settings.size === 'string' && /^([1-9]\d{2,3})x([1-9]\d{2,3})$/.exec(settings.size);
    if (!match) invalid('Image size must be explicit WIDTHxHEIGHT dimensions.');
    const [, width, height] = match.map(Number);
    const pixels = width * height;
    if (width % 16 || height % 16 || Math.max(width, height) > 3840
        || Math.max(width / height, height / width) > 3 || pixels <= 655360 || pixels > 8294400) {
        invalid('Image dimensions must be multiples of 16, at most 3840 per edge, ratio at most 3:1, and 655360 < pixels <= 8294400.');
    }
    if (!['low', 'medium', 'high', 'xhigh', 'max', 'auto'].includes(settings.quality)) invalid('Unsupported image quality.');
    if (settings.tenantId !== null && (typeof settings.tenantId !== 'string' || !GUID.test(settings.tenantId))) {
        invalid('Tenant must be a GUID.');
    }
    if (settings.outputFormat !== 'png' || settings.n !== 1 || settings.auth !== 'azure-cli' || settings.apiVersion !== 'preview') {
        invalid('This provider requires PNG, n=1, Azure CLI Entra authentication, and the v1 image preview API.');
    }
    return settings;
}

export function resolveRoundSettings(defaults, overrides = {}) {
    if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)
        || ![Object.prototype, null].includes(Object.getPrototypeOf(overrides))
        || Object.keys(overrides).some((key) => !['model', 'size', 'quality'].includes(key))) {
        invalid('Round settings accept only model, size, and quality; endpoint and authentication cannot be overridden.');
    }
    const settings = validateSettings(defaults);
    // The API calls an Azure deployment by name, even though its request field
    // (and the user-facing round override) is named "model".
    if (Object.hasOwn(overrides, 'model')) settings.deployment = overrides.model;
    if (Object.hasOwn(overrides, 'size')) settings.size = overrides.size;
    if (Object.hasOwn(overrides, 'quality')) settings.quality = overrides.quality;
    return validateSettings(settings);
}

function readSettings(root) {
    let file = {};
    try {
        const filePath = path.join(root, '.env');
        if (statSync(filePath).size > 64 * 1024) invalid('The root .env file exceeds 64 KiB.');
        file = parseEnv(readFileSync(filePath, 'utf8'));
    } catch (error) {
        if (error.code !== 'ENOENT') {
            if (error instanceof FoundryError) throw error;
            invalid('The root .env file could not be read or parsed.');
        }
    }
    const env = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key] ?? file[key]]));
    return validateSettings({
        endpoint: env.FOUNDRY_ENDPOINT ?? DEFAULT_SETTINGS.endpoint,
        deployment: env.FOUNDRY_IMAGE_DEPLOYMENT ?? DEFAULT_SETTINGS.deployment,
        size: env.FOUNDRY_IMAGE_SIZE ?? DEFAULT_SETTINGS.size,
        quality: env.FOUNDRY_IMAGE_QUALITY ?? DEFAULT_SETTINGS.quality,
        tenantId: process.env.FOUNDRY_TENANT_ID ?? process.env.AZURE_TENANT_ID
            ?? file.FOUNDRY_TENANT_ID ?? file.AZURE_TENANT_ID ?? null,
    });
}

export async function cliToken({ tenantId }, execute = execFileAsync) {
    let result;
    try {
        // No user configuration is interpolated into a shell command. A tenant
        // setting pins the already signed-in CLI tenant; it never changes login.
        const { stdout } = process.platform === 'win32'
            ? await execute(process.env.ComSpec || 'C:\\Windows\\System32\\cmd.exe', ['/d', '/s', '/c', TOKEN_COMMAND], {
                windowsHide: true, timeout: CLI_TOKEN_TIMEOUT_MS, maxBuffer: 256 * 1024,
            })
            : await execute('az', ['account', 'get-access-token', '--resource', TOKEN_RESOURCE, '--output', 'json', '--only-show-errors'], {
                timeout: CLI_TOKEN_TIMEOUT_MS, maxBuffer: 256 * 1024,
            });
        result = JSON.parse(stdout);
    } catch (error) {
        if (error?.code === 'ETIMEDOUT' || (error?.killed && error.code == null)) {
            throw new FoundryError('authentication_timeout', 'Azure CLI token acquisition exceeded 180 seconds. Check CLI responsiveness before retrying.');
        }
        throw new FoundryError('authentication_failed', 'Azure CLI could not acquire an Entra token. Check your existing az login.');
    }
    if (tenantId && String(result.tenant).toLowerCase() !== tenantId.toLowerCase()) {
        throw new FoundryError('tenant_mismatch', 'The signed-in Azure CLI tenant does not match the configured tenant.');
    }
    return result.accessToken;
}

function requestIdOf(response) {
    const value = response.headers.get('x-request-id') ?? response.headers.get('apim-request-id')
        ?? response.headers.get('x-ms-request-id');
    return typeof value === 'string' && /^[\w:-]{1,128}$/.test(value) ? value : null;
}

async function boundedJson(response, maximum, paid) {
    const declared = response.headers.get('content-length');
    if (declared && (!/^\d+$/.test(declared) || Number(declared) > maximum)) {
        await response.body?.cancel().catch(() => {});
        throw new FoundryError('response_too_large', 'Foundry response exceeds the memory limit.', { unknownOutcome: paid });
    }
    if (!response.body) throw new FoundryError('invalid_response', 'Foundry returned an empty response.', { unknownOutcome: paid });
    const reader = response.body.getReader();
    const chunks = [];
    let length = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            length += value.byteLength;
            if (length > maximum) {
                await reader.cancel().catch(() => {});
                throw new FoundryError('response_too_large', 'Foundry response exceeds the memory limit.', { unknownOutcome: paid });
            }
            chunks.push(Buffer.from(value));
        }
        return JSON.parse(Buffer.concat(chunks, length).toString('utf8'));
    } catch (error) {
        if (error instanceof FoundryError) throw error;
        throw new FoundryError('invalid_response', 'Foundry response was interrupted or was not valid JSON.', { unknownOutcome: paid });
    } finally {
        reader.releaseLock();
    }
}

export function inspectPng(buffer, expectedSize) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 45 || buffer.length > MAX_IMAGE_BYTES
        || !buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        || buffer.readUInt32BE(8) !== 13 || buffer.toString('ascii', 12, 16) !== 'IHDR') {
        throw new FoundryError('invalid_image', 'Generated output is not a bounded PNG image.', { unknownOutcome: true });
    }
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    if (!width || !height || width > 3840 || height > 3840 || width * height > 8294400
        || (expectedSize && expectedSize !== `${width}x${height}`)) {
        throw new FoundryError('image_dimensions_mismatch', 'Generated PNG dimensions do not match the requested dimensions.', { unknownOutcome: true });
    }
    let offset = 8;
    let hasData = false;
    let ended = false;
    while (offset + 12 <= buffer.length) {
        const length = buffer.readUInt32BE(offset);
        if (length > buffer.length - offset - 12) break;
        const type = buffer.toString('ascii', offset + 4, offset + 8);
        if (type === 'IDAT') hasData = true;
        offset += 12 + length;
        if (type === 'IEND') {
            ended = length === 0 && offset === buffer.length;
            break;
        }
    }
    if (!hasData || !ended) throw new FoundryError('invalid_image', 'Generated PNG is incomplete.', { unknownOutcome: true });
    return { width, height, bytes: buffer.length };
}

function usageOf(input, depth = 0) {
    if (!input || typeof input !== 'object' || Array.isArray(input) || depth > 3) return null;
    const result = {};
    for (const [key, value] of Object.entries(input).slice(0, 40)) {
        if (!/^[a-z_]{1,64}$/.test(key)) continue;
        if (typeof value === 'number' && Number.isFinite(value) && value >= 0) result[key] = value;
        else if (value && typeof value === 'object') {
            const nested = usageOf(value, depth + 1);
            if (nested) result[key] = nested;
        }
    }
    return Object.keys(result).length ? result : null;
}

async function readReference(root, input, budget) {
    if (typeof input !== 'string' || !path.isAbsolute(input)) throw new FoundryError('invalid_reference', 'References must be absolute local image paths.');
    const target = await realpath(input).catch(() => null);
    const relative = target && path.relative(root, target);
    if (!target || !relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
        throw new FoundryError('invalid_reference', 'Reference image must be inside the workbench repository.');
    }
    let handle;
    try {
        handle = await open(target, 'r');
        const info = await handle.stat();
        if (!info.isFile() || info.size < 8 || info.size > MAX_IMAGE_BYTES || info.size > budget) {
            throw new FoundryError('invalid_reference', 'Reference images exceed the per-image or aggregate memory limit.');
        }
        const buffer = Buffer.alloc(info.size);
        let read = 0;
        while (read < buffer.length) {
            const { bytesRead } = await handle.read(buffer, read, buffer.length - read, read);
            if (!bytesRead) throw new FoundryError('invalid_reference', 'Reference image changed while being read.');
            read += bytesRead;
        }
        const type = buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'image/png'
            : buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff ? 'image/jpeg' : null;
        if (!type) throw new FoundryError('invalid_reference', 'Reference image must be PNG or JPEG.');
        return { buffer, type };
    } catch (error) {
        if (error instanceof FoundryError) throw error;
        throw new FoundryError('invalid_reference', 'Reference image could not be read.');
    } finally {
        await handle?.close();
    }
}

export class FoundryProvider {
    #root;
    #fetch;
    #tokenProvider;
    #settings;

    constructor({ root, fetchImpl = globalThis.fetch, tokenProvider = cliToken }) {
        if (typeof root !== 'string' || !root) invalid('Repository root is required.');
        this.#root = path.resolve(root);
        this.#settings = readSettings(this.#root);
        this.#fetch = fetchImpl;
        this.#tokenProvider = tokenProvider;
    }

    get settings() { return structuredClone(this.#settings); }

    resolveSettings(overrides = {}) { return resolveRoundSettings(this.#settings, overrides); }

    async #token(settings) {
        let token;
        try {
            const acquired = await this.#tokenProvider({
                tenantId: settings.tenantId, resource: TOKEN_RESOURCE, scope: `${TOKEN_RESOURCE}/.default`,
            });
            token = typeof acquired === 'string' ? acquired : acquired?.token ?? acquired?.accessToken;
        } catch (error) {
            if (error instanceof FoundryError) throw error;
            throw new FoundryError('authentication_failed', 'Azure CLI could not acquire an Entra token.');
        }
        if (typeof token !== 'string' || token.length < 1 || token.length > 128 * 1024 || /[\s\u0000-\u001f]/.test(token)) {
            throw new FoundryError('authentication_failed', 'Azure CLI did not return a valid Entra token.');
        }
        return token;
    }

    async preflight() {
        const settings = this.settings;
        const token = await this.#token(settings);
        let response;
        try {
            response = await this.#fetch(`${settings.endpoint}/models`, {
                method: 'GET', headers: { Authorization: `Bearer ${token}` },
                redirect: 'error', signal: AbortSignal.timeout(30000),
            });
        } catch {
            throw new FoundryError('preflight_unavailable', 'The read-only model endpoint could not be reached.');
        }
        const dimensions = settings.size.split('x').map(Number);
        const base = {
            settings, generated: false, generationVerified: false, requestId: requestIdOf(response),
            experimental4k: Math.max(...dimensions) > 2560 || Math.min(...dimensions) > 1440,
        };
        if ([404, 405, 501].includes(response.status)) {
            await response.body?.cancel().catch(() => {});
            return { ...base, ok: false, auth: 'token-acquired', model: 'unverified', listing: 'unsupported', status: response.status };
        }
        if (!response.ok) {
            await response.body?.cancel().catch(() => {});
            throw new FoundryError(response.status === 401 || response.status === 403 ? 'access_denied' : 'preflight_failed',
                'The read-only Foundry model endpoint rejected the request.', { status: response.status, requestId: base.requestId });
        }
        const body = await boundedJson(response, 2 * MIB, false);
        if (!Array.isArray(body.data)) throw new FoundryError('invalid_response', 'The model listing response has an unsupported shape.');
        const found = body.data.some((model) => model?.id === settings.deployment);
        // Listing proves only visibility, not entitlement to a particular paid
        // image operation or support for experimental resolution/quality.
        return {
            ...base, ok: found, auth: 'verified', model: found ? 'visible' : 'not-listed',
            listing: 'supported', generationVerified: false, status: response.status,
        };
    }

    async generate({ prompt, references = [], settings: overrides } = {}) {
        if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 32000) {
            throw new FoundryError('invalid_prompt', 'An image prompt of 1–32000 characters is required.');
        }
        if (!Array.isArray(references) || references.length > 16 || new Set(references).size !== references.length) {
            throw new FoundryError('invalid_reference', 'Supply up to 16 distinct reference images.');
        }
        const settings = validateSettings({ ...this.#settings, ...overrides });
        const parameters = {
            model: settings.deployment, prompt, n: 1, size: settings.size,
            quality: settings.quality, output_format: 'png',
        };
        let body;
        const headers = {};
        if (references.length) {
            const root = await realpath(this.#root);
            body = new FormData();
            for (const [key, value] of Object.entries(parameters)) body.append(key, String(value));
            let remaining = MAX_INPUT_BYTES;
            for (let index = 0; index < references.length; index++) {
                const image = await readReference(root, references[index], remaining);
                remaining -= image.buffer.length;
                body.append('image[]', new Blob([image.buffer], { type: image.type }), `reference-${index + 1}.${image.type === 'image/png' ? 'png' : 'jpg'}`);
            }
            // input_fidelity is deliberately omitted: deployment aliases do not
            // prove model-specific support for that optional parameter.
        } else {
            body = JSON.stringify(parameters);
            headers['Content-Type'] = 'application/json';
        }
        headers.Authorization = `Bearer ${await this.#token(settings)}`;
        let response;
        let requestId = null;
        try {
            // A paid POST is made exactly once. Aborts, broken streams and
            // unreadable successful responses require an explicit user retry.
            response = await this.#fetch(`${settings.endpoint}/images/${references.length ? 'edits' : 'generations'}?api-version=preview`, {
                method: 'POST', headers, body, redirect: 'error', signal: AbortSignal.timeout(15 * 60 * 1000),
            });
            requestId = requestIdOf(response);
            if (!response.ok) {
                await response.body?.cancel().catch(() => {});
                const type = response.status === 401 || response.status === 403 ? 'access_denied'
                    : response.status === 429 ? 'rate_limited' : 'generation_rejected';
                throw new FoundryError(type, 'Foundry rejected the image request. No automatic retry was attempted.', {
                    status: response.status, unknownOutcome: response.status >= 500, requestId,
                });
            }
            const result = await boundedJson(response, MAX_RESPONSE_BYTES, true);
            const encoded = result.data?.[0]?.b64_json;
            if (!Array.isArray(result.data) || result.data.length !== 1 || typeof encoded !== 'string'
                || encoded.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4 || encoded.length % 4
                || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
                throw new FoundryError('invalid_response', 'Expected exactly one bounded base64 PNG from Foundry.', { unknownOutcome: true });
            }
            const buffer = Buffer.from(encoded, 'base64');
            inspectPng(buffer, settings.size);
            return { buffer, extension: 'png', usage: usageOf(result.usage), requestId };
        } catch (error) {
            if (error instanceof FoundryError) {
                error.requestId ??= requestId;
                throw error;
            }
            throw new FoundryError('unknown_outcome', 'The image request outcome is unknown. It may have incurred a charge; explicitly acknowledge before retrying.', {
                unknownOutcome: true, status: response?.status ?? 0, requestId,
            });
        }
    }
}
