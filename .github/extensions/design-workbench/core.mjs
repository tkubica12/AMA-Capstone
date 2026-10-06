import { createHash, randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import path from 'node:path';
import { lstat, mkdir, open, realpath, rename, unlink } from 'node:fs/promises';
import { FoundryError, FoundryProvider, inspectPng, resolveRoundSettings, validateSettings } from './foundry.mjs';
import { createAgentReview, verifyAgentReviewPolicy, validateAgentReport, applyAgentReport, refreshAgentReview, latestAgentReview, bestReviewedAttempt, agentReviewFinished } from './agent-review.mjs';

const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
const HOST = hostname();
const MAX_STATE = 64 * 1024 * 1024;
const localProjectLocks = new Map();
const now = () => new Date().toISOString();
const copy = (value) => structuredClone(value);
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const digest = (buffer) => createHash('sha256').update(buffer).digest('hex');
const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export class WorkbenchError extends Error {
    constructor(code, message, status = 400) {
        super(message);
        this.name = 'WorkbenchError';
        this.code = code;
        this.type = code;
        this.status = status;
    }
}

function fail(code, message, status) { throw new WorkbenchError(code, message, status); }

function slug(value, label = 'Project ID') {
    if (typeof value !== 'string' || !SLUG.test(value)) fail('invalid_id', `${label} must be a lowercase slug of 1–64 characters.`);
    return value;
}

function text(value, label, maximum = 32000) {
    if (typeof value !== 'string' || !value.trim() || value.length > maximum) {
        fail('invalid_input', `${label} must be nonempty text of at most ${maximum} characters.`);
    }
    return value.trim();
}

function plain(value, label) {
    if (!value || typeof value !== 'object' || Array.isArray(value)
        || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) fail('invalid_input', `${label} must be an object.`);
    return value;
}

function bool(value, label) {
    if (typeof value !== 'boolean') fail('invalid_input', `${label} must be a boolean.`);
    return value;
}

function jsonValue(value, label, maximum = 512 * 1024) {
    let encoded;
    const seen = new Set();
    function validate(item, depth = 0) {
        if (depth > 32) fail('invalid_input', `${label} is nested too deeply.`);
        if (item === null || typeof item === 'string' || typeof item === 'boolean') return;
        if (typeof item === 'number' && Number.isFinite(item)) return;
        if (typeof item !== 'object' || seen.has(item)) fail('invalid_input', `${label} must contain only JSON data.`);
        if (!Array.isArray(item)) plain(item, label);
        seen.add(item);
        for (const child of Object.values(item)) validate(child, depth + 1);
        seen.delete(item);
    }
    validate(value);
    try { encoded = JSON.stringify(value); } catch { fail('invalid_input', `${label} must contain only JSON data.`); }
    if (Buffer.byteLength(encoded) > maximum) fail('invalid_input', `${label} exceeds its storage limit.`);
    return JSON.parse(encoded);
}

async function exists(file) {
    try { return await lstat(file); } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
    }
}

async function directory(parent, name) {
    const target = path.join(parent, name);
    await mkdir(target).catch((error) => { if (error.code !== 'EEXIST') throw error; });
    const info = await lstat(target);
    if (!info.isDirectory() || info.isSymbolicLink()) fail('unsafe_path', 'Workbench directories must not be symbolic links.', 409);
    return target;
}

async function safePath(base, relative, createParents = false) {
    if (typeof relative !== 'string' || path.isAbsolute(relative)) fail('unsafe_path', 'Invalid workbench artifact path.', 409);
    const pieces = relative.split(/[\\/]/);
    if (pieces.some((piece) => !piece || piece === '.' || piece === '..' || /[:\u0000]/.test(piece))) {
        fail('unsafe_path', 'Invalid workbench artifact path.', 409);
    }
    let current = base;
    for (const [index, piece] of pieces.entries()) {
        if (index < pieces.length - 1 && createParents) current = await directory(current, piece);
        else {
            current = path.join(current, piece);
            const info = await exists(current);
            if (info?.isSymbolicLink() || (info && index < pieces.length - 1 && !info.isDirectory())) {
                fail('unsafe_path', 'Workbench artifacts must not traverse symbolic links.', 409);
            }
        }
    }
    return current;
}

async function readBounded(file, maximum = MAX_STATE) {
    const info = await lstat(file);
    if (!info.isFile() || info.isSymbolicLink() || info.size > maximum) fail('invalid_storage', 'Workbench file type or size is invalid.', 409);
    const handle = await open(file, 'r');
    try {
        const buffer = Buffer.alloc(info.size);
        let offset = 0;
        while (offset < buffer.length) {
            const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, offset);
            if (!bytesRead) fail('invalid_storage', 'Workbench file changed during reading.', 409);
            offset += bytesRead;
        }
        return buffer;
    } finally { await handle.close(); }
}

async function readJson(file, maximum = MAX_STATE) {
    try { return JSON.parse((await readBounded(file, maximum)).toString('utf8')); } catch (error) {
        if (error instanceof WorkbenchError || error.code === 'ENOENT') throw error;
        fail('invalid_storage', 'Workbench JSON could not be read.', 409);
    }
}

async function atomicWrite(file, content) {
    const staging = `${file}.${randomUUID()}.writing`;
    let handle;
    try {
        handle = await open(staging, 'wx', 0o600);
        await handle.writeFile(content);
        await handle.sync();
        await handle.close();
        handle = null;
        const renameDeadline = performance.now() + 1000;
        while (true) {
            try { await rename(staging, file); break; } catch (error) {
                // Retry the same atomic rename on transient Windows contention;
                // never delete the destination or replace a paid request.
                if (process.platform !== 'win32' || !['EPERM', 'EBUSY'].includes(error.code)
                    || performance.now() >= renameDeadline) throw error;
                await delay(25);
            }
        }
        // POSIX permits syncing a directory. Windows does not, but the staged
        // file was flushed before its same-directory atomic replacement.
        if (process.platform !== 'win32') {
            const folder = await open(path.dirname(file), 'r');
            try { await folder.sync(); } finally { await folder.close(); }
        }
    } finally {
        await handle?.close();
        await unlink(staging).catch((error) => { if (error.code !== 'ENOENT') throw error; });
    }
}

function ownerAlive(owner) {
    if (!owner || owner.host !== HOST || !Number.isSafeInteger(owner.pid) || owner.pid <= 0) return 'unknown';
    try { process.kill(owner.pid, 0); return true; } catch (error) { return error.code === 'ESRCH' ? false : 'unknown'; }
}

async function lockOwner(file) {
    try {
        const owner = await readJson(file, 4096);
        return owner && typeof owner.id === 'string' ? owner : null;
    } catch (error) {
        if (error.code === 'ENOENT') return undefined;
        if (error instanceof WorkbenchError) return null;
        throw error;
    }
}

async function claimLock(file, metadata = {}) {
    const owner = { id: randomUUID(), pid: process.pid, host: HOST, createdAt: now(), ...metadata };
    let handle;
    try {
        handle = await open(file, 'wx', 0o600);
        await handle.writeFile(json(owner));
        await handle.sync();
    } finally { await handle?.close(); }
    return owner;
}

async function releaseLock(file, owner) {
    const deadline = performance.now() + 1000;
    while (true) {
        const current = await lockOwner(file);
        if (current === undefined) return;
        if (current?.id === owner.id) {
            await unlink(file);
            return;
        }
        if (current === null && performance.now() < deadline) {
            await delay(25);
            continue;
        }
        fail('lock_recovery_required', 'Workbench lock ownership could not be verified during release. The lock was not removed.', 423);
    }
}

async function inProcessProjectLock(file, operation) {
    const key = process.platform === 'win32' ? file.toLowerCase() : file;
    const previous = localProjectLocks.get(key) ?? Promise.resolve();
    let release;
    const current = new Promise((resolve) => { release = resolve; });
    localProjectLocks.set(key, current);
    // Serialize local callers fairly instead of repeatedly opening a lock that
    // this process owns. Filesystem locks still exclude other processes.
    await previous;
    try { return await operation(); } finally {
        release();
        if (localProjectLocks.get(key) === current) localProjectLocks.delete(key);
    }
}

async function recoverDeadLock(file) {
    const owner = await lockOwner(file);
    if (owner === undefined) return false;
    if (ownerAlive(owner) !== false) return false;
    // Recovery is serialized separately, and the owner is re-read after taking
    // that guard. Neither elapsed time nor a failed permission check proves death.
    const guard = `${file}.recovery`;
    let guardOwner;
    try { guardOwner = await claimLock(guard); } catch (error) {
        if (error.code === 'EEXIST') fail('lock_recovery_required', 'A lock-recovery guard needs inspection. No active or ambiguous lock was stolen.', 423);
        throw error;
    }
    try {
        const latest = await lockOwner(file);
        if (latest?.id !== owner.id || ownerAlive(latest) !== false) return false;
        await unlink(file);
        return true;
    } finally { await releaseLock(guard, guardOwner); }
}

async function acquireLock(file, { wait = true, metadata = {} } = {}) {
    const deadline = Date.now() + (wait ? 10000 : 0);
    const ioDeadline = Date.now() + (wait ? 10000 : 1000);
    while (true) {
        try { return await claimLock(file, metadata); } catch (error) {
            // Windows can reject wx while a deleted lock still has open handles.
            // Only local acquisition is retried, never the provider's paid POST.
            if (process.platform === 'win32' && error.syscall === 'open' && ['EPERM', 'EACCES', 'EBUSY'].includes(error.code)) {
                if (Date.now() >= ioDeadline) {
                    fail('lock_unavailable', 'Windows denied access to the workbench lock. Check filesystem permissions or another process holding the file.', 423);
                }
                await delay(25);
                continue;
            }
            if (error.code !== 'EEXIST') throw error;
        }
        if (await recoverDeadLock(file)) continue;
        const owner = await lockOwner(file);
        if (owner === undefined) continue;
        if (ownerAlive(owner) === 'unknown' && (owner !== null || Date.now() >= deadline)) {
            fail('lock_recovery_required', 'Workbench lock ownership is ambiguous. Inspect its owner; no lock was stolen.', 423);
        }
        if (Date.now() >= deadline) fail('project_busy', 'Another process is using this workbench project.', 423);
        await delay(25);
    }
}

function checkState(state, projectId) {
    if (!state || state.schemaVersion !== 1 || state.projectId !== projectId
        || !Number.isSafeInteger(state.revision) || state.revision < 1
        || !['exploration', 'materials', 'handoff'].includes(state.phase)
        || !Array.isArray(state.rounds) || !Array.isArray(state.feedback)
        || !Array.isArray(state.approvedDirectionIds) || !Array.isArray(state.approvedMaterialIds)) {
        fail('invalid_storage', 'Project state is invalid or uses an unsupported schema.', 409);
    }
    if (!Object.hasOwn(state, 'feedbackDrafts')) state.feedbackDrafts = {};
    if (!state.feedbackDrafts || typeof state.feedbackDrafts !== 'object' || Array.isArray(state.feedbackDrafts)) {
        fail('invalid_storage', 'Stored feedback drafts must be an object keyed by round ID.', 409);
    }
    const ids = new Set();
    for (const round of state.rounds) {
        slug(round.id, 'Stored round ID');
        if (!['exploration', 'materials'].includes(round.kind) || !Array.isArray(round.variants) || round.variants.length !== 5) {
            fail('invalid_storage', 'Stored round must contain exactly five variants.', 409);
        }
        if (round.agentReview) verifyAgentReviewPolicy(round.agentReview);
        if (round.designRevisions?.length) {
            const active = round.designRevisions.at(-1);
            if (round.agentReview?.userRevision?.id !== active.id
                || round.activeSpecificationRevision !== active.specificationRevision
                || round.agentReview.userRevision.policyHash !== active.policyHash
                || !round.activeSpecificationSnapshot) {
                fail('invalid_storage', 'The active design revision has lost its frozen requirements or policy provenance.', 409);
            }
        }
        for (const variant of round.variants) {
            slug(variant.id, 'Stored image ID');
            if (ids.has(variant.id) || !['pending', 'generating', 'succeeded', 'failed', 'unknown'].includes(variant.status)
                || !Array.isArray(variant.referenceIds)) fail('invalid_storage', 'Stored variant is invalid.', 409);
            ids.add(variant.id);
        }
    }
    return state;
}

function revision(state, expected) {
    if (!Number.isSafeInteger(expected) || expected !== state.revision) {
        fail('revision_conflict', `Project revision changed; refresh state (current revision ${state.revision}).`, 409);
    }
}

function findRound(state, roundId) {
    slug(roundId, 'Round ID');
    const round = state.rounds.find((item) => item.id === roundId);
    if (!round) fail('round_not_found', 'Round was not found.', 404);
    return round;
}

function validateRatings(round, input, { partial = false } = {}) {
    if (!Array.isArray(input) || input.length > 5 || (!partial && input.length !== 5)) {
        fail('invalid_ratings', partial ? 'Save up to five distinct image ratings in a draft.' : 'Rate all five images exactly once.');
    }
    const seen = new Set();
    return Array.from(input).map((item) => {
        plain(item, 'Rating');
        if (partial && Object.keys(item).some((key) => !['imageId', 'score', 'likes', 'dislikes', 'selected'].includes(key))) {
            fail('invalid_ratings', 'Draft ratings can contain only imageId, score, likes, dislikes, and selected.');
        }
        const unrated = partial && (item.score === undefined || item.score === null);
        if (!round.variants.some((variant) => variant.id === item.imageId) || seen.has(item.imageId)
            || (!unrated && (!Number.isInteger(item.score) || item.score < 1 || item.score > 10))) {
            fail('invalid_ratings', partial
                ? 'Draft ratings require distinct current image IDs and integer scores from 1 to 10, or null for unrated images.'
                : 'Each current image needs one unique integer score from 1 to 10.');
        }
        seen.add(item.imageId);
        const rating = {
            imageId: item.imageId, score: unrated ? null : item.score,
            selected: bool(item.selected ?? false, 'Selected'),
        };
        for (const key of ['likes', 'dislikes']) {
            if (item[key] !== undefined) {
                if (typeof item[key] !== 'string' || item[key].length > 8000) fail('invalid_ratings', 'Rating notes must be text of at most 8000 characters.');
                rating[key] = item[key].trim();
            }
        }
        return rating;
    });
}

function findImage(state, imageId) {
    slug(imageId, 'Image ID');
    for (const round of state.rounds) {
        const variant = round.variants.find((item) => item.id === imageId);
        if (variant) return { round, variant };
    }
    fail('image_not_found', 'Image was not found.', 404);
}

function summarizeRound(round) {
    const statuses = round.variants.map((variant) => variant.status);
    round.status = statuses.every((status) => status === 'succeeded') ? 'complete'
        : statuses.includes('generating') ? 'generating'
            : statuses.includes('unknown') ? 'unknown'
                : statuses.includes('succeeded') ? 'partial'
                    : statuses.includes('failed') ? 'failed' : 'planned';
    refreshAgentReview(round);
}

function attemptPath(roundId, imageId, attemptId) {
    slug(attemptId, 'Attempt ID');
    return path.join('rounds', roundId, 'images', `${imageId}-${attemptId}.png`);
}

function safeUsage(value, depth = 0) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || depth > 3) return null;
    const result = {};
    for (const [key, item] of Object.entries(value).slice(0, 40)) {
        if (!/^[a-z_]{1,64}$/.test(key)) continue;
        if (typeof item === 'number' && Number.isFinite(item) && item >= 0) result[key] = item;
        else if (item && typeof item === 'object') {
            const nested = safeUsage(item, depth + 1);
            if (nested) result[key] = nested;
        }
    }
    return Object.keys(result).length ? result : null;
}

function safeRequestId(value) { return typeof value === 'string' && /^[\w:-]{1,128}$/.test(value) ? value : null; }

function safeError(error) {
    const known = error instanceof FoundryError || error instanceof WorkbenchError;
    return {
        type: known ? error.type : 'provider_error',
        message: known ? error.message : 'Image generation failed. Provider details were withheld to protect credentials.',
        status: Number.isInteger(error?.status) ? error.status : 0,
        unknownOutcome: error?.unknownOutcome === true,
        requestId: safeRequestId(error?.requestId),
    };
}

async function immutableFile(base, relative, content) {
    const target = await safePath(base, relative, true);
    const present = await exists(target);
    if (present) {
        const saved = await readBounded(target, Math.max(MAX_STATE, Buffer.byteLength(content)));
        if (!saved.equals(Buffer.isBuffer(content) ? content : Buffer.from(content))) {
            fail('artifact_conflict', 'An immutable workbench artifact already exists with different content.', 409);
        }
        return;
    }
    await atomicWrite(target, content);
}

async function appendEvent(base, event) {
    const file = await safePath(base, 'events.jsonl');
    let handle;
    try { handle = await open(file, 'r+'); } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        handle = await open(file, 'wx+', 0o600);
    }
    try {
        const { size } = await handle.stat();
        if (size) {
            const count = Math.min(size, 64 * 1024);
            const tail = Buffer.alloc(count);
            await handle.read(tail, 0, count, size - count);
            const newline = tail.lastIndexOf(10);
            if (newline < 0) {
                if (event.revision !== 1 || size > count) fail('invalid_storage', 'Audit log has an incomplete oversized entry.', 409);
                await handle.truncate(0);
            } else {
                if (newline !== count - 1) await handle.truncate(size - count + newline + 1);
                const lines = tail.subarray(0, newline).toString('utf8').split('\n');
                let last;
                try { last = JSON.parse(lines.at(-1)); } catch {
                    fail('invalid_storage', 'Audit log has an invalid final entry.', 409);
                }
                if (last.id === event.id && last.revision === event.revision) return;
                if (last.revision + 1 !== event.revision) fail('invalid_storage', 'Audit revisions are not consecutive.', 409);
            }
        }
        const line = Buffer.from(`${JSON.stringify(event)}\n`);
        const end = (await handle.stat()).size;
        let written = 0;
        while (written < line.length) {
            const result = await handle.write(line, written, line.length - written, end + written);
            written += result.bytesWritten;
        }
        await handle.sync();
    } finally { await handle.close(); }
}

async function applyTransaction(base, transaction, projectId) {
    checkState(transaction.state, projectId);
    if (!Array.isArray(transaction.artifacts) || transaction.artifacts.length > 20
        || !transaction.event || transaction.event.revision !== transaction.state.revision) {
        fail('invalid_storage', 'Workbench transaction is invalid.', 409);
    }
    const currentFile = await safePath(base, 'project.json');
    if (await exists(currentFile)) {
        const current = checkState(await readJson(currentFile), projectId);
        if (![transaction.state.revision - 1, transaction.state.revision].includes(current.revision)
            || (current.revision === transaction.state.revision && json(current) !== json(transaction.state))) {
            fail('invalid_storage', 'A stale transaction cannot overwrite a different project revision.', 409);
        }
    } else if (transaction.state.revision !== 1) {
        fail('invalid_storage', 'An existing project snapshot is missing.', 409);
    }
    for (const artifact of transaction.artifacts) {
        if (typeof artifact.content !== 'string') fail('invalid_storage', 'Workbench transaction artifact is invalid.', 409);
        if (artifact.mutable) await atomicWrite(await safePath(base, artifact.path, true), artifact.content);
        else await immutableFile(base, artifact.path, artifact.content);
    }
    await atomicWrite(currentFile, json(transaction.state));
    await appendEvent(base, transaction.event);
    await unlink(await safePath(base, '.transaction.json'));
}

async function commit(base, state, type, detail = {}, artifacts = []) {
    state.revision++;
    state.updatedAt = now();
    const transaction = {
        state, artifacts,
        event: { id: randomUUID(), revision: state.revision, at: state.updatedAt, type, ...detail },
    };
    const encoded = json(transaction);
    if (Buffer.byteLength(encoded) > MAX_STATE) fail('storage_limit', 'Project state has reached its storage limit; create a new project.', 409);
    await atomicWrite(await safePath(base, '.transaction.json'), encoded);
    await applyTransaction(base, transaction, state.projectId);
    return state;
}

async function load(base, projectId) {
    const pending = await safePath(base, '.transaction.json');
    if (await exists(pending)) await applyTransaction(base, await readJson(pending), projectId);
    try { return checkState(await readJson(await safePath(base, 'project.json')), projectId); } catch (error) {
        if (error.code === 'ENOENT') fail('project_not_found', 'Project was not found.', 404);
        throw error;
    }
}

async function imageFile(base, state, imageId) {
    const { round, variant } = findImage(state, imageId);
    if (variant.status !== 'succeeded' || !variant.successfulAttemptId
        || variant.imagePath !== attemptPath(round.id, variant.id, variant.successfulAttemptId)) {
        fail('image_not_ready', 'Only completed known images are available.', 409);
    }
    const target = await safePath(base, variant.imagePath);
    const info = await exists(target);
    if (!info?.isFile()) fail('image_missing', 'The completed image file is missing.', 409);
    const buffer = await readBounded(target, 40 * 1024 * 1024);
    inspectPng(buffer, round.settings.size);
    if (digest(buffer) !== variant.sha256) fail('image_changed', 'The completed image no longer matches its immutable lineage.', 409);
    return target;
}

async function attemptFile(base, round, variant, attemptId) {
    slug(attemptId, 'Attempt ID');
    const attempt = variant.attempts.find((item) => item.id === attemptId);
    const hash = attempt?.sha256 ?? (variant.successfulAttemptId === attemptId ? variant.sha256 : null);
    if (attempt?.status !== 'succeeded' || !hash
        || attempt.imagePath !== attemptPath(round.id, variant.id, attemptId)) {
        fail('image_not_ready', 'Only saved successful attempts are available.', 409);
    }
    const target = await safePath(base, attempt.imagePath);
    const buffer = await readBounded(target, 40 * 1024 * 1024);
    inspectPng(buffer, round.settings.size);
    if (digest(buffer) !== hash) fail('image_changed', 'The saved attempt no longer matches its immutable lineage.', 409);
    return target;
}

async function useSavedAttempt(base, round, variant, attempt) {
    await attemptFile(base, round, variant, attempt.id);
    Object.assign(variant, { status: 'succeeded', imagePath: attempt.imagePath, successfulAttemptId: attempt.id,
        sha256: attempt.sha256, width: attempt.width, height: attempt.height, usage: attempt.usage, requestId: attempt.requestId,
        prompt: attempt.prompt ?? variant.pendingRepair?.previousPrompt ?? variant.prompt });
    delete variant.error;
    delete variant.pendingRepair;
}

async function restoreSavedAttempt(base, round, variant) {
    const last = variant.attempts.findLast((item) => item.status === 'succeeded');
    if (!last) return false;
    await useSavedAttempt(base, round, variant, last);
    return true;
}

async function presentBestReviewedAttempts(base, state, round) {
    if (!round.agentReview || !agentReviewFinished(round)
        || state.feedbackDrafts[round.id] || state.feedback.some((item) => item.roundId === round.id)
        || round.variants.some((variant) => ['pending', 'generating'].includes(variant.status))) return [];
    const selections = [];
    for (const variant of round.variants) {
        const best = bestReviewedAttempt(variant);
        if (!best) continue;
        const { attempt, review, unresolved } = best;
        if (variant.successfulAttemptId === attempt.id && variant.presentation?.reviewId === review.id) continue;
        const previousAttemptId = variant.successfulAttemptId;
        await useSavedAttempt(base, round, variant, attempt);
        variant.presentation = { selection: 'best-reviewed', attemptId: attempt.id, imageHash: attempt.sha256,
            reviewId: review.id, passedChecks: review.results.length - unresolved,
            totalChecks: review.results.length, selectedAt: now() };
        selections.push({ imageId: variant.id, previousAttemptId, ...variant.presentation });
    }
    // Selection changes presentation, never the loop's stopping status or progress counters.
    return selections;
}

async function verifyCompleteRound(base, state, round) {
    if (round.status !== 'complete' || !round.variants.every((variant) => variant.status === 'succeeded')) {
        fail('round_incomplete', 'All five round images must be completed and saved first.', 409);
    }
    for (const variant of round.variants) await imageFile(base, state, variant.id);
}

async function recoverInterrupted(base, state, globalLock) {
    const lease = await lockOwner(globalLock);
    let changed = false;
    for (const round of state.rounds) {
        for (const variant of round.variants) {
            if (variant.status !== 'generating') continue;
            const attempt = variant.attempts?.at(-1);
            if (!attempt) fail('invalid_storage', 'A generating image is missing its reservation.', 409);
            if (lease?.id === attempt.runId && ownerAlive(lease) !== false) continue;
            const relative = attemptPath(round.id, variant.id, attempt.id);
            const output = await safePath(base, relative);
            let recovered = false;
            if (await exists(output)) {
                try {
                    const buffer = await readBounded(output, 40 * 1024 * 1024);
                    const dimensions = inspectPng(buffer, round.settings.size);
                    Object.assign(variant, {
                        status: 'succeeded', imagePath: relative, successfulAttemptId: attempt.id,
                        sha256: digest(buffer), ...dimensions, usage: null, requestId: null, recovered: true,
                    });
                    delete variant.error;
                    Object.assign(attempt, { status: 'succeeded', completedAt: now(), recovered: true,
                        imagePath: relative, sha256: variant.sha256, ...dimensions });
                    recovered = true;
                } catch (error) {
                    if (!(error instanceof FoundryError)) throw error;
                }
            }
            if (!recovered) {
                const error = {
                    type: 'interrupted_request', status: 0, unknownOutcome: true,
                    message: 'The previous process stopped before recording an outcome. It may have incurred a charge; acknowledge before retrying.',
                    requestId: null,
                };
                Object.assign(variant, { status: 'unknown', error });
                Object.assign(attempt, { status: 'unknown', error, completedAt: now() });
            }
            changed = true;
        }
        summarizeRound(round);
    }
    if (changed) await commit(base, state, 'interrupted-generation-recovered');
    return state;
}

/**
 * Async factory. The returned service is independent of canvas/session lifetime.
 * Mutations use expectedRevision except generation, whose immutable slot
 * reservations and root-wide lease enforce at most two paid requests at once.
 */
export async function createWorkbench({ root, provider } = {}) {
    if (typeof root !== 'string' || !root) fail('invalid_input', 'Repository root is required.');
    const canonicalRoot = await realpath(path.resolve(root));
    const storage = await directory(canonicalRoot, '.design-workbench');
    const projects = await directory(storage, 'projects');
    const globalLock = await safePath(storage, '.generation.lock');
    provider ??= new FoundryProvider({ root: canonicalRoot });
    if (typeof provider.generate !== 'function') fail('invalid_provider', 'An image provider is required.');

    function currentSettings() {
        try { return validateSettings(jsonValue(provider.settings, 'Provider settings', 16000)); } catch (error) {
            if (error instanceof FoundryError || error instanceof WorkbenchError) throw error;
            fail('invalid_provider', 'Image provider settings could not be read.', 500);
        }
    }

    async function projectDirectory(projectId, create = false) {
        slug(projectId);
        for (const folder of [storage, projects]) {
            const info = await lstat(folder);
            if (!info.isDirectory() || info.isSymbolicLink()) fail('unsafe_path', 'Workbench storage must not traverse symbolic links.', 409);
        }
        const target = path.join(projects, projectId);
        if (create) return directory(projects, projectId);
        const info = await exists(target);
        if (!info) fail('project_not_found', 'Project was not found.', 404);
        if (!info.isDirectory() || info.isSymbolicLink()) fail('unsafe_path', 'Project path must be a local directory.', 409);
        return target;
    }

    async function locked(projectId, operation, { create = false, allowMissing = false } = {}) {
        const base = await projectDirectory(projectId, create);
        const lockFile = await safePath(base, '.lock');
        return inProcessProjectLock(lockFile, async () => {
            const owner = await acquireLock(lockFile);
            try {
                let state;
                try { state = await load(base, projectId); } catch (error) {
                    if (!allowMissing || error.code !== 'project_not_found') throw error;
                }
                if (state) await recoverInterrupted(base, state, globalLock);
                return await operation(base, state);
            } finally { await releaseLock(lockFile, owner); }
        });
    }

    async function getState(projectId) { return locked(projectId, async (_base, state) => copy(state)); }

    async function preflight() {
        if (typeof provider.preflight !== 'function') {
            fail('preflight_unsupported', 'This image provider does not support a read-only preflight.', 501);
        }
        return provider.preflight();
    }

    async function openProject(input = {}) {
        plain(input, 'Project');
        const projectId = slug(input.projectId);
        const createOnly = bool(input.createOnly === undefined ? false : input.createOnly, 'Create only');
        return locked(projectId, async (base, existing) => {
            if (existing) {
                if (createOnly) fail('project_exists', 'A project with this ID already exists. Choose a different ID or explicitly reopen the existing project.', 409);
                return copy(existing);
            }
            const state = {
                schemaVersion: 1, projectId, title: text(input.title, 'Title', 200),
                brief: text(input.brief, 'Brief'), aiTestMode: bool(input.aiTestMode ?? false, 'AI test mode'),
                revision: 0, phase: 'exploration', rounds: [], feedback: [], feedbackDrafts: {},
                approvedDirectionIds: [], approvedMaterialIds: [], specification: null,
                specificationRevision: null, createdAt: now(),
            };
            await commit(base, state, 'project-created', { aiTestMode: state.aiTestMode });
            return copy(state);
        }, { create: true, allowMissing: true });
    }

    async function planRound(projectId, input = {}) {
        plain(input, 'Round');
        return locked(projectId, async (base, state) => {
            revision(state, input.expectedRevision);
            if (!['exploration', 'materials'].includes(input.kind) || state.phase !== input.kind) {
                fail('phase_conflict', 'Round kind does not match the current project phase.', 409);
            }
            const latest = state.rounds.at(-1);
            const feedback = latest && state.feedback.find((item) => item.roundId === latest.id);
            const campaign = input.campaignId ? state.materialCampaign : null;
            if (input.campaignId && (!campaign || campaign.id !== input.campaignId || input.kind !== 'materials')) {
                fail('campaign_conflict', 'Use the saved material campaign identity only for its authorized scenarios.', 409);
            }
            const campaignContinuation = campaign && latest?.kind === 'materials'
                && latest.campaignId === campaign.id && agentReviewFinished(latest)
                && !feedback && !state.feedbackDrafts[latest.id];
            if (latest && (latest.status !== 'complete' || (!feedback && !campaignContinuation)
                || (latest.kind === input.kind && feedback && feedback.decision !== 'iterate'))) {
                fail('feedback_required', 'Complete and review the latest round before planning another.', 409);
            }
            if (input.kind === 'materials' && (!state.approvedDirectionIds.length || !state.specification)) {
                fail('specification_required', 'Approve a direction and save the specification before planning materials.', 409);
            }
            if (!Array.isArray(input.variants) || input.variants.length !== 5) {
                fail('invalid_variants', 'A round must contain exactly five purposeful variants.');
            }
            const names = new Set();
            const prompts = new Set();
            const scenarioIds = new Set();
            const assignedScenarios = new Set(state.rounds.flatMap((round) => round.variants.map((variant) => variant.scenarioId)).filter(Boolean));
            const variants = input.variants.map((item) => {
                plain(item, 'Variant');
                const title = text(item.title, 'Variant title', 160);
                const prompt = text(item.prompt, 'Variant prompt');
                if (names.has(title.toLowerCase()) || prompts.has(prompt.toLowerCase())) {
                    fail('duplicate_variant', 'All five variants must have distinct names and prompts.');
                }
                names.add(title.toLowerCase());
                prompts.add(prompt.toLowerCase());
                if (campaign) {
                    const scenario = campaign.scenarios.find((entry) => entry.scenarioId === item.scenarioId);
                    if (!scenario || scenarioIds.has(item.scenarioId) || assignedScenarios.has(item.scenarioId)) {
                        fail('scenario_conflict', 'Each campaign scenario gets one durable variant; do not reset its budget in another round.', 409);
                    }
                    scenarioIds.add(item.scenarioId);
                } else if (item.scenarioId !== undefined) {
                    fail('campaign_required', 'Scenario bindings require an explicitly authorized material campaign.', 409);
                }
                if (!Array.isArray(item.referenceIds) || item.referenceIds.length > 16
                    || new Set(item.referenceIds).size !== item.referenceIds.length) {
                    fail('invalid_references', 'Variant referenceIds must contain up to 16 distinct image IDs.');
                }
                const referenceLineage = item.referenceIds.map((imageId) => {
                    const source = findImage(state, imageId);
                    if (source.variant.status !== 'succeeded') fail('invalid_references', 'References must be completed workbench images.');
                    return { imageId, roundId: source.round.id, sha256: source.variant.sha256 };
                });
                return {
                    id: `image-${randomUUID()}`, title, prompt, referenceIds: [...item.referenceIds],
                    referenceLineage, status: 'pending', imagePath: null, attempts: [],
                    ...(campaign ? { scenarioId: item.scenarioId } : {}),
                };
            });
            const agentReview = input.agentReview === undefined ? undefined : createAgentReview(input.agentReview);
            if (campaign && (!agentReview || agentReview.maxAttemptsPerVariant !== campaign.maxAttemptsPerVariant
                || agentReview.noProgressLimit !== campaign.noProgressLimit)) {
                fail('campaign_budget_conflict', 'Campaign rounds must use the authorized per-scenario limits.', 409);
            }
            const settings = resolveRoundSettings(currentSettings(), input.settings);
            const round = {
                id: `round-${randomUUID()}`, kind: input.kind, rationale: text(input.rationale, 'Rationale', 8000),
                status: 'planned', settings, variants, createdAt: now(), plannedRevision: state.revision + 1,
                feedbackUsedId: feedback?.id ?? null, feedbackUsedRevision: feedback?.revision ?? null,
                specificationRevision: state.specificationRevision,
                specificationSnapshot: copy(state.specification), approvedDirectionIds: [...state.approvedDirectionIds],
                ...(agentReview ? { agentReview } : {}),
                ...(campaign ? { campaignId: campaign.id } : {}),
            };
            refreshAgentReview(round);
            state.rounds.push(round);
            const artifacts = [
                { path: path.join('rounds', round.id, 'plan.json'), content: json(round) },
                ...variants.map((variant) => ({
                    path: path.join('rounds', round.id, `${variant.id}.prompt.txt`), content: `${variant.prompt}\n`,
                })),
            ];
            await commit(base, state, 'round-planned', { roundId: round.id, kind: round.kind }, artifacts);
            return copy(state);
        });
    }

    async function generateRound(projectId, input = {}) {
        plain(input, 'Generation request');
        slug(input.roundId, 'Round ID');
        const retryFailed = bool(input.retryFailed ?? false, 'Retry failed');
        const acknowledgeUnknown = bool(input.acknowledgeUnknown ?? false, 'Acknowledge unknown');
        findRound(await getState(projectId), input.roundId);
        let lease;
        try { lease = await acquireLock(globalLock, { wait: false, metadata: { projectId, roundId: input.roundId } }); } catch (error) {
            if (error.code === 'project_busy') return getState(projectId);
            throw error;
        }
        try {
            const jobs = await locked(projectId, async (_base, state) => {
                const round = findRound(state, input.roundId);
                if (round.status === 'complete') return [];
                if (round.agentReview?.status === 'cancelled') fail('review_stopped', 'The agent review was stopped; no more paid calls are allowed in this round.', 409);
                if (state.rounds.at(-1)?.id !== round.id || state.phase !== round.kind) {
                    fail('round_not_current', 'Only the current unreviewed round can be generated.', 409);
                }
                if (retryFailed && !acknowledgeUnknown && round.variants.some((variant) => variant.status === 'unknown')) {
                    fail('unknown_acknowledgement_required', 'A previous request may have incurred a charge. Explicitly acknowledge its unknown outcome before retrying.', 409);
                }
                const candidates = round.variants.filter((variant) => variant.status === 'pending'
                    || (retryFailed && variant.status === 'failed')
                    || (retryFailed && acknowledgeUnknown && variant.status === 'unknown'));
                const eligible = candidates.filter((variant) => !round.agentReview || variant.reviewStatus !== 'capped');
                if (candidates.length && !eligible.length) fail('review_capped', 'Agent review attempt or no-progress limit reached. Resume does not reset the budget.', 409);
                return eligible.map((variant) => variant.id);
            });
            let cursor = 0;
            async function worker() {
                while (cursor < jobs.length) {
                    const imageId = jobs[cursor++];
                    const reservation = await locked(projectId, async (base, state) => {
                        const round = findRound(state, input.roundId);
                        const variant = round.variants.find((item) => item.id === imageId);
                        if (round.agentReview && (round.agentReview.status === 'cancelled'
                            || variant.attempts.length >= round.agentReview.maxAttemptsPerVariant
                            || variant.reviewStatus === 'capped')) {
                            fail('review_capped', 'No paid requests remain for this variant.', 409);
                        }
                        const references = [];
                        for (const referenceId of variant.referenceIds) references.push(await imageFile(base, state, referenceId));
                        const attempt = {
                            id: `attempt-${randomUUID()}`, number: variant.attempts.length + 1,
                            status: 'generating', runId: lease.id, startedAt: now(),
                            retry: variant.status !== 'pending', acknowledgedUnknown: variant.status === 'unknown' && acknowledgeUnknown,
                            prompt: variant.prompt, referenceLineage: copy(variant.referenceLineage),
                            kind: variant.pendingUserRevision ? 'user-revision'
                                : variant.pendingRepair ? 'repair' : variant.attempts.length ? 'transport-retry' : 'initial',
                            ...(variant.pendingUserRevision ? { userRevisionId: variant.pendingUserRevision } : {}),
                            ...(variant.pendingRepair ? { repair: copy(variant.pendingRepair) } : {}),
                        };
                        variant.status = 'generating';
                        delete variant.error;
                        variant.attempts.push(attempt);
                        summarizeRound(round);
                        await commit(base, state, 'image-request-reserved', { roundId: round.id, imageId, attemptId: attempt.id });
                        return { base, prompt: variant.prompt, settings: copy(round.settings), references, attempt: copy(attempt) };
                    });
                    let result;
                    let error;
                    let dimensions;
                    let relative;
                    try {
                        result = await provider.generate({
                            prompt: reservation.prompt, references: reservation.references, settings: reservation.settings,
                        });
                        if (result?.extension !== 'png') throw new FoundryError('invalid_image', 'Provider must return PNG output.', { unknownOutcome: true });
                        dimensions = inspectPng(result.buffer, reservation.settings.size);
                        relative = attemptPath(input.roundId, imageId, reservation.attempt.id);
                        await immutableFile(reservation.base, relative, result.buffer);
                    } catch (caught) { error = safeError(caught); }
                    await locked(projectId, async (base, state) => {
                        const round = findRound(state, input.roundId);
                        const variant = round.variants.find((item) => item.id === imageId);
                        const attempt = variant.attempts.at(-1);
                        if (attempt.id !== reservation.attempt.id || variant.status !== 'generating') {
                            fail('reservation_conflict', 'Image reservation changed while the provider was running.', 409);
                        }
                        attempt.completedAt = now();
                        if (error) {
                            variant.status = error.unknownOutcome ? 'unknown' : 'failed';
                            variant.error = error;
                            Object.assign(attempt, { status: variant.status, error });
                        } else {
                            Object.assign(variant, {
                                status: 'succeeded', imagePath: relative, successfulAttemptId: attempt.id,
                                ...dimensions, sha256: digest(result.buffer),
                                usage: safeUsage(result.usage), requestId: safeRequestId(result.requestId),
                            });
                            Object.assign(attempt, {
                                status: 'succeeded', imagePath: relative, sha256: variant.sha256,
                                usage: variant.usage, requestId: variant.requestId, ...dimensions,
                            });
                        }
                        summarizeRound(round);
                        await commit(base, state, error ? 'image-request-failed' : 'image-request-succeeded', {
                            roundId: round.id, imageId, attemptId: attempt.id, status: variant.status,
                        }, [{ path: path.join('rounds', round.id, 'attempts', `${attempt.id}.json`), content: json(attempt) }]);
                        if (error && variant.reviewStatus === 'capped' && await restoreSavedAttempt(base, round, variant)) {
                            summarizeRound(round);
                            await commit(base, state, 'capped-image-restored', { roundId: round.id, imageId,
                                restoredAttemptId: variant.successfulAttemptId, uncertainAttemptId: attempt.id });
                        }
                    });
                }
            }
            // allSettled keeps the lease until both workers have stopped, even
            // if one encounters a local disk error after a paid request.
            const results = await Promise.allSettled([worker(), worker()]);
            const rejected = results.find((result) => result.status === 'rejected');
            if (rejected) throw rejected.reason;
            await locked(projectId, async (base, state) => {
                const round = findRound(state, input.roundId);
                const selections = await presentBestReviewedAttempts(base, state, round);
                if (selections.length) await commit(base, state, 'best-reviewed-attempts-selected', { roundId: round.id, selections });
            });
        } finally { await releaseLock(globalLock, lease); }
        return getState(projectId);
    }

    function reviewableRound(state, roundId) {
        const round = findRound(state, roundId);
        if (state.rounds.at(-1)?.id !== round.id || state.phase !== round.kind
            || state.feedback.some((item) => item.roundId === round.id)) {
            fail('round_not_current', 'Agent review can only change the current round before human feedback.', 409);
        }
        return round;
    }

    async function configureAgentReview(projectId, input = {}) {
        plain(input, 'Agent review');
        return locked(projectId, async (base, state) => {
            revision(state, input.expectedRevision);
            const round = reviewableRound(state, input.roundId);
            if (round.agentReview) fail('review_already_configured', 'Review criteria and caps are frozen; they cannot be replaced or reset.', 409);
            if (round.variants.some((variant) => variant.status === 'generating') || state.feedbackDrafts[round.id]) {
                fail('review_busy', 'Configure review before generation or human feedback editing, not while either is in progress.', 409);
            }
            round.agentReview = createAgentReview(input.policy);
            refreshAgentReview(round);
            await commit(base, state, 'agent-review-configured', { roundId: round.id }, [
                { path: path.join('rounds', round.id, 'agent-review-policy.json'), content: json(round.agentReview) },
            ]);
            return copy(state);
        });
    }

    async function amendAgentReviewBudget(projectId, input = {}) {
        plain(input, 'Review budget amendment');
        return locked(projectId, async (base, state) => {
            revision(state, input.expectedRevision);
            const round = reviewableRound(state, input.roundId);
            const policy = round.agentReview;
            if (!policy || policy.status === 'cancelled') fail('review_not_active', 'A stopped or unconfigured review cannot be reopened by a budget amendment.', 409);
            if (state.feedbackDrafts[round.id] || round.variants.some((variant) => ['pending', 'generating', 'failed', 'unknown'].includes(variant.status)
                || variant.attempts.at(-1)?.status === 'unknown')) {
                fail('review_busy', 'Amend only settled known images before human feedback editing; uncertain transport outcomes need separate recovery.', 409);
            }
            const previousPolicy = { criteria: copy(policy.criteria), evidence: copy(policy.evidence),
                maxAttemptsPerVariant: policy.maxAttemptsPerVariant, noProgressLimit: policy.noProgressLimit };
            const limits = { maxAttemptsPerVariant: input.maxAttemptsPerVariant, noProgressLimit: input.noProgressLimit };
            const updated = createAgentReview({ ...previousPolicy, ...limits });
            if (updated.maxAttemptsPerVariant < policy.maxAttemptsPerVariant || updated.noProgressLimit < policy.noProgressLimit
                || updated.policyHash === policy.policyHash) {
                fail('invalid_budget_amendment', 'An authorized amendment must increase at least one limit without lowering the other or changing criteria.', 409);
            }
            const amendment = { id: `budget-${randomUUID()}`, actor: 'user-directed', createdAt: now(),
                authorization: text(input.authorization, 'User authorization', 8000),
                previousPolicy, previousPolicyHash: policy.policyHash, limits, policyHash: updated.policyHash,
                counters: round.variants.map((variant) => ({ imageId: variant.id, attemptsUsed: variant.attempts.length,
                    noProgress: variant.noProgress ?? 0, reviewStatus: variant.reviewStatus, presentation: copy(variant.presentation ?? null) })) };
            Object.assign(policy, limits, { policyHash: updated.policyHash });
            (policy.budgetAmendments ??= []).push(amendment);
            for (const variant of round.variants) {
                if (variant.reviewStatus === 'capped' && latestAgentReview(variant)?.verdict === 'needs-repair'
                    && variant.attempts.length < policy.maxAttemptsPerVariant && (variant.noProgress ?? 0) < policy.noProgressLimit) {
                    delete variant.presentation;
                }
            }
            refreshAgentReview(round);
            await commit(base, state, 'agent-review-budget-amended', { roundId: round.id, amendmentId: amendment.id }, [
                { path: path.join('rounds', round.id, 'budget-amendments', `${amendment.id}.json`), content: json(amendment) },
            ]);
            return copy(state);
        });
    }

    async function authorizeMaterialCampaign(projectId, input = {}) {
        plain(input, 'Material campaign');
        return locked(projectId, async (base, state) => {
            revision(state, input.expectedRevision);
            if (state.phase !== 'materials' || !state.specification || !state.approvedDirectionIds.length) {
                fail('specification_required', 'Material campaigns require an approved direction and saved specification.', 409);
            }
            if (state.materialCampaign) fail('campaign_exists', 'A saved campaign cannot be replaced to reset scenario budgets.', 409);
            const latest = state.rounds.at(-1);
            if (latest?.kind === 'materials' && (latest.status !== 'complete' || state.feedbackDrafts[latest.id]
                || state.feedback.some((entry) => entry.roundId === latest.id))) {
                fail('review_busy', 'Bind existing materials only after generation settles and before human feedback editing.', 409);
            }
            const limits = createAgentReview({ criteria: [{ id: 'campaign-limits', passCondition: 'Validate authorized limits only.' }],
                maxAttemptsPerVariant: input.maxAttemptsPerVariant, noProgressLimit: input.noProgressLimit });
            if (!Array.isArray(input.scenarios) || !input.scenarios.length || input.scenarios.length > 100 || input.scenarios.length % 5) {
                fail('invalid_scenarios', 'Authorize a whole number of five-screen batches, at most 100 scenarios.');
            }
            const seen = new Set();
            const images = new Set();
            const bindings = [];
            const scenarios = input.scenarios.map((item, index) => {
                plain(item, 'Campaign scenario');
                const scenarioId = slug(item.scenarioId, 'Scenario ID');
                if (seen.has(scenarioId) || !state.specification.scenarios.some((scenario) => scenario.id === scenarioId)) {
                    fail('scenario_conflict', 'Authorize distinct scenario IDs present in the saved specification.', 409);
                }
                seen.add(scenarioId);
                if (item.imageId !== undefined) {
                    const { round, variant } = findImage(state, item.imageId);
                    if (round.id !== latest?.id || round.kind !== 'materials' || images.has(item.imageId)
                        || round.agentReview?.maxAttemptsPerVariant !== limits.maxAttemptsPerVariant
                        || round.agentReview?.noProgressLimit !== limits.noProgressLimit) {
                        fail('campaign_budget_conflict', 'Existing images must belong to the current material round with matching amended limits.', 409);
                    }
                    images.add(item.imageId);
                    bindings.push({ round, variant, scenarioId });
                }
                return { number: index + 1, scenarioId, title: text(item.title, 'Scenario title', 200),
                    purpose: text(item.purpose, 'Business purpose', 8000), composition: text(item.composition, 'Composition', 8000),
                    executiveDecisions: text(item.executiveDecisions, 'Executive decisions', 8000) };
            });
            if (latest?.kind === 'materials' && images.size !== latest.variants.length) {
                fail('scenario_conflict', 'Bind every existing material image exactly once; do not orphan its attempt history.', 409);
            }
            const campaign = { id: `campaign-${randomUUID()}`, actor: 'user-directed', createdAt: now(),
                title: text(input.title, 'Campaign title', 200), authorization: text(input.authorization, 'User authorization', 24000),
                maxAttemptsPerVariant: limits.maxAttemptsPerVariant, noProgressLimit: limits.noProgressLimit,
                specificationRevision: state.specificationRevision, scenarios };
            for (const { round, variant, scenarioId } of bindings) {
                round.campaignId = campaign.id;
                variant.scenarioId = scenarioId;
            }
            state.materialCampaign = campaign;
            await commit(base, state, 'material-campaign-authorized', { campaignId: campaign.id, scenarioCount: scenarios.length }, [
                { path: path.join('campaigns', campaign.id, 'authorization.json'), content: json({ ...campaign,
                    existingBindings: bindings.map(({ round, variant, scenarioId }) => ({ roundId: round.id, imageId: variant.id, scenarioId,
                        attemptsUsed: variant.attempts.length, noProgress: variant.noProgress ?? 0 })) }) },
            ]);
            return copy(state);
        });
    }

    async function extendMaterialCampaign(projectId, input = {}) {
        plain(input, 'Material campaign extension');
        return locked(projectId, async (base, state) => {
            revision(state, input.expectedRevision);
            const campaign = state.materialCampaign;
            if (state.phase !== 'materials' || !state.specification || !campaign || campaign.id !== input.campaignId) {
                fail('campaign_conflict', 'Extend the existing material campaign before handoff; never replace its identity.', 409);
            }
            const latest = reviewableRound(state, state.rounds.at(-1)?.id);
            const rounds = state.rounds.filter((round) => round.campaignId === campaign.id);
            const variants = rounds.flatMap((round) => round.variants);
            if (latest.campaignId !== campaign.id || rounds.some((round) => round.status !== 'complete'
                || !round.agentReview || !agentReviewFinished(round) || round.agentReview.status === 'cancelled'
                || state.feedbackDrafts[round.id])
                || campaign.scenarios.some((scenario) => !variants.some((variant) => variant.scenarioId === scenario.scenarioId))) {
                fail('campaign_incomplete', 'Finish all existing authorized screens and their bounded reviews before appending coverage.', 409);
            }
            if (input.maxAttemptsPerVariant !== campaign.maxAttemptsPerVariant || input.noProgressLimit !== campaign.noProgressLimit) {
                fail('campaign_budget_conflict', 'A coverage extension must retain the existing authorized limits; amend budgets separately.', 409);
            }
            if (!Array.isArray(input.scenarios) || !input.scenarios.length || input.scenarios.length % 5
                || campaign.scenarios.length + input.scenarios.length > 100) {
                fail('invalid_scenarios', 'Append whole five-screen batches with at most 100 total scenarios.');
            }
            const seen = new Set(state.specification.scenarios.map((scenario) => scenario.id));
            const canonicalScenarios = [];
            const scenarios = input.scenarios.map((item, index) => {
                plain(item, 'Additional campaign scenario');
                const scenarioId = slug(item.scenarioId, 'Scenario ID');
                plain(item.canonicalScenario, 'Canonical scenario');
                if (seen.has(scenarioId) || campaign.scenarios.some((scenario) => scenario.scenarioId === scenarioId)
                    || item.imageId !== undefined || item.canonicalScenario.id !== scenarioId) {
                    fail('scenario_conflict', 'Append distinct new canonical IDs only; never rebind an existing image or scenario.', 409);
                }
                seen.add(scenarioId);
                canonicalScenarios.push(copy(item.canonicalScenario));
                return { number: campaign.scenarios.length + index + 1, scenarioId,
                    title: text(item.title, 'Scenario title', 200), purpose: text(item.purpose, 'Business purpose', 8000),
                    composition: text(item.composition, 'Composition', 8000),
                    executiveDecisions: text(item.executiveDecisions, 'Executive decisions', 8000) };
            });
            const specification = jsonValue({ ...state.specification,
                scenarios: [...state.specification.scenarios, ...canonicalScenarios] }, 'Specification', 1024 * 1024);
            const amendment = { id: `scope-${randomUUID()}`, actor: 'user-directed', createdAt: now(),
                campaignId: campaign.id, authorization: text(input.authorization, 'User authorization', 24000),
                previousTitle: campaign.title, previousScenarioCount: campaign.scenarios.length,
                previousSpecificationRevision: state.specificationRevision, specificationRevision: state.revision + 1,
                maxAttemptsPerVariant: campaign.maxAttemptsPerVariant, noProgressLimit: campaign.noProgressLimit,
                scenarios: copy(scenarios), canonicalScenarios,
                preservedImages: variants.map((variant) => ({ imageId: variant.id, scenarioId: variant.scenarioId,
                    attemptsUsed: variant.attempts.length, noProgress: variant.noProgress ?? 0,
                    reviewStatus: variant.reviewStatus, attemptId: variant.successfulAttemptId, imageHash: variant.sha256,
                    presentation: copy(variant.presentation ?? null) })) };
            campaign.title = text(input.title, 'Campaign title', 200);
            campaign.scenarios.push(...scenarios);
            (campaign.scopeAmendments ??= []).push(amendment);
            state.specification = specification;
            state.specificationRevision = amendment.specificationRevision;
            await commit(base, state, 'material-campaign-extended', { campaignId: campaign.id, amendmentId: amendment.id,
                scenarioCount: campaign.scenarios.length, specificationRevision: state.specificationRevision }, [
                { path: path.join('campaigns', campaign.id, 'scope-amendments', `${amendment.id}.json`), content: json(amendment) },
                { path: path.join('scene', 'scenarios.json'), content: json(specification.scenarios), mutable: true },
                { path: path.join('specifications', `revision-${state.specificationRevision}.json`), content: json(specification) },
            ]);
            return copy(state);
        });
    }

    async function reassessMaterialCampaign(projectId, input = {}) {
        plain(input, 'Campaign reassessment');
        return locked(projectId, async (base, state) => {
            revision(state, input.expectedRevision);
            const round = reviewableRound(state, input.roundId);
            const campaign = state.materialCampaign;
            if (!campaign || round.campaignId !== campaign.id || campaign.reassessment
                || state.rounds.find((entry) => entry.campaignId === campaign.id)?.id !== round.id) {
                fail('reassessment_not_allowed', 'Reassess an explicitly authorized campaign once; never reset it through repeated rejudging.', 409);
            }
            if (!round.agentReview || round.agentReview.status === 'cancelled' || state.feedbackDrafts[round.id]) {
                fail('review_busy', 'Do not reassess cancelled reviews or images under human feedback editing.', 409);
            }
            if (!Array.isArray(input.reviews) || input.reviews.length !== round.variants.length
                || new Set(input.reviews.map((report) => report?.imageId)).size !== round.variants.length) {
                fail('invalid_input', 'Provide fresh independent findings for every existing campaign image.');
            }
            const reports = input.reviews.map((report) => validateAgentReport(report, round.agentReview));
            for (const report of reports) {
                const variant = round.variants.find((item) => item.id === report.imageId);
                if (!variant || variant.status !== 'succeeded' || variant.successfulAttemptId !== report.attemptId
                    || variant.sha256 !== report.imageHash || !latestAgentReview(variant)
                    || variant.attempts.at(-1)?.status !== 'succeeded') {
                    fail('review_image_conflict', 'Reassessment requires settled, previously reviewed current attempts and exact hashes.', 409);
                }
                await imageFile(base, state, variant.id);
            }
            const reassessment = { id: `reassessment-${randomUUID()}`, actor: 'agent-review', createdAt: now(),
                campaignId: campaign.id, authorization: campaign.authorization, policyHash: round.agentReview.policyHash,
                previous: round.variants.map((variant) => ({ imageId: variant.id, attemptsUsed: variant.attempts.length,
                    noProgress: variant.noProgress ?? 0, bestAgentReview: copy(variant.bestAgentReview),
                    reviewStatus: variant.reviewStatus, presentation: copy(variant.presentation ?? null) })) };
            const artifacts = [];
            for (const report of reports) {
                const variant = round.variants.find((item) => item.id === report.imageId);
                Object.assign(report, { id: `review-${randomUUID()}`, actor: 'agent-review', createdAt: now(),
                    policyHash: round.agentReview.policyHash, scopeId: reassessment.id, baselineReassessment: true,
                    improved: null, noProgress: variant.noProgress ?? 0 });
                const failures = report.results.filter((item) => item.status !== 'pass').map((item) => item.checkId);
                report.verdict = report.results.some((item) => item.status === 'blocked') ? 'blocked'
                    : failures.length ? 'needs-repair' : 'passed';
                variant.reviewScopeId = reassessment.id;
                variant.bestAgentReview = { failures, passed: report.results.filter((item) => item.status === 'pass').map((item) => item.checkId) };
                variant.agentReviews.push(report);
                delete variant.presentation;
                artifacts.push({ path: path.join('rounds', round.id, 'agent-reviews', `${report.id}.json`), content: json(report) });
            }
            campaign.reassessment = reassessment;
            refreshAgentReview(round);
            const selections = await presentBestReviewedAttempts(base, state, round);
            artifacts.push({ path: path.join('campaigns', campaign.id, 'reassessment.json'), content: json(reassessment) });
            await commit(base, state, 'material-campaign-reassessed', { campaignId: campaign.id, reassessmentId: reassessment.id,
                reviewIds: reports.map((report) => report.id), selections }, artifacts);
            return copy(state);
        });
    }

    async function reviseMaterialRound(projectId, input = {}) {
        plain(input, 'User-directed material revision');
        return locked(projectId, async (base, state) => {
            revision(state, input.expectedRevision);
            const round = reviewableRound(state, input.roundId);
            const campaign = state.materialCampaign;
            if (input.maxAttemptsPerVariant !== undefined || input.noProgressLimit !== undefined) {
                fail('campaign_budget_conflict', 'A design revision cannot change either stopping limit.', 409);
            }
            if (state.phase !== 'materials' || !campaign || campaign.id !== input.campaignId
                || round.campaignId !== campaign.id || !state.specification || state.approvedMaterialIds.length) {
                fail('campaign_conflict', 'Revise the current material campaign before material approval or handoff.', 409);
            }
            if (!round.agentReview || !agentReviewFinished(round) || !['passed', 'capped'].includes(round.agentReview.status)
                || state.feedbackDrafts[round.id] || round.status !== 'complete'
                || round.variants.some((variant) => variant.status !== 'succeeded'
                    || variant.attempts.at(-1)?.status !== 'succeeded' || variant.pendingRepair)) {
                fail('review_busy', 'A user-directed revision requires a settled terminal batch with no human draft, cancellation or unknown transport.', 409);
            }
            if (round.variants.some((variant) => variant.attempts.length >= round.agentReview.maxAttemptsPerVariant)) {
                fail('review_capped', 'A user-directed redesign cannot reset or exceed the lifetime paid-attempt allowance.', 409);
            }
            if (!Array.isArray(input.variants) || input.variants.length !== 5
                || new Set(input.variants.map((item) => item?.imageId)).size !== 5) {
                fail('invalid_variants', 'Revise exactly the five current image identities; do not create replacement budgets.');
            }
            const previousPolicy = copy(round.agentReview);
            const policy = createAgentReview({ criteria: input.criteria, evidence: copy(previousPolicy.evidence),
                maxAttemptsPerVariant: previousPolicy.maxAttemptsPerVariant, noProgressLimit: previousPolicy.noProgressLimit });
            const seenPrompts = new Set();
            const updates = input.variants.map((item) => {
                plain(item, 'Revised material');
                const variant = round.variants.find((entry) => entry.id === item.imageId);
                const scenario = variant && campaign.scenarios.find((entry) => entry.scenarioId === variant.scenarioId);
                const original = scenario && state.specification.scenarios.find((entry) => entry.id === scenario.scenarioId);
                plain(item.canonicalScenario, 'Revised canonical scenario');
                if (!scenario || !original || item.canonicalScenario.id !== scenario.scenarioId
                    || JSON.stringify(item.canonicalScenario) === JSON.stringify(original)) {
                    fail('scenario_conflict', 'A new user-directed scope needs changed canonical requirements for each unchanged scenario identity.', 409);
                }
                const prompt = text(item.prompt, 'Revised prompt');
                if (seenPrompts.has(prompt)) fail('duplicate_variant', 'The five revised scenarios need distinct prompts.');
                seenPrompts.add(prompt);
                return { imageId: variant.id, scenarioId: scenario.scenarioId, prompt,
                    composition: text(item.composition, 'Revised composition', 8000),
                    canonicalScenario: copy(item.canonicalScenario) };
            });
            const addendum = text(input.styleGuideAddendum, 'Scoped style-guide addendum', 12000);
            const specification = jsonValue({ ...state.specification,
                styleGuide: `${state.specification.styleGuide}\n\n${addendum}`,
                scenarios: state.specification.scenarios.map((scenario) =>
                    updates.find((item) => item.scenarioId === scenario.id)?.canonicalScenario ?? scenario),
            }, 'Specification', 1024 * 1024);
            const amendment = { id: `design-${randomUUID()}`, actor: 'user-directed', createdAt: now(),
                campaignId: campaign.id, roundId: round.id, authorization: text(input.authorization, 'User authorization', 24000),
                rationale: text(input.rationale, 'Revision rationale', 8000),
                previousSpecificationRevision: state.specificationRevision, specificationRevision: state.revision + 1,
                previousPolicy, policy: { criteria: copy(policy.criteria), evidence: copy(policy.evidence),
                    maxAttemptsPerVariant: policy.maxAttemptsPerVariant, noProgressLimit: policy.noProgressLimit },
                policyHash: policy.policyHash, updates, styleGuideAddendum: addendum,
                preserved: round.variants.map((variant) => ({ imageId: variant.id, scenarioId: variant.scenarioId,
                    attemptsUsed: variant.attempts.length, noProgress: variant.noProgress ?? 0,
                    attemptId: variant.successfulAttemptId, imageHash: variant.sha256,
                    reviewStatus: variant.reviewStatus, presentation: copy(variant.presentation ?? null) })),
            };
            policy.userRevision = { id: amendment.id, actor: amendment.actor, authorization: amendment.authorization,
                previousPolicy, policy: copy(amendment.policy), policyHash: policy.policyHash };
            for (const update of updates) {
                const variant = round.variants.find((entry) => entry.id === update.imageId);
                Object.assign(variant, { prompt: update.prompt, userRevisionPrompt: update.prompt,
                    status: 'pending', imagePath: null, reviewScopeId: amendment.id, userRevisionBaselinePending: true,
                    pendingUserRevision: amendment.id });
                delete variant.presentation;
                delete variant.bestAgentReview;
                const scenario = campaign.scenarios.find((entry) => entry.scenarioId === update.scenarioId);
                scenario.composition = update.composition;
            }
            round.agentReview = policy;
            (round.designRevisions ??= []).push(amendment);
            round.activeSpecificationRevision = amendment.specificationRevision;
            round.activeSpecificationSnapshot = copy(specification);
            state.specification = specification;
            state.specificationRevision = amendment.specificationRevision;
            summarizeRound(round);
            await commit(base, state, 'material-round-revised-by-user', { campaignId: campaign.id, roundId: round.id,
                amendmentId: amendment.id, specificationRevision: state.specificationRevision }, [
                { path: path.join('rounds', round.id, 'design-revisions', `${amendment.id}.json`), content: json(amendment) },
                { path: path.join('campaigns', campaign.id, 'design-revisions', `${amendment.id}.json`), content: json(amendment) },
                { path: path.join('specifications', `revision-${state.specificationRevision}.json`), content: json(specification) },
                { path: path.join('scene', 'scenarios.json'), content: json(specification.scenarios), mutable: true },
                { path: path.join('approved', 'style-guide.md'), content: `${specification.styleGuide}\n`, mutable: true },
            ]);
            return copy(state);
        });
    }

    async function getAgentReviewPacket(projectId, input = {}) {
        plain(input, 'Review packet');
        return locked(projectId, async (base, state) => {
            const round = findRound(state, input.roundId);
            if (!round.agentReview) fail('review_not_configured', 'Opt in to agent review with concrete criteria first.', 409);
            const ids = input.imageIds ?? round.variants.filter((item) => item.reviewStatus === 'awaiting-review').map((item) => item.id);
            if (!Array.isArray(ids) || !ids.length || ids.length > 5 || new Set(ids).size !== ids.length) {
                fail('invalid_input', 'Request 1-5 distinct current images for inspection.');
            }
            const images = [];
            for (const id of ids) {
                const variant = round.variants.find((item) => item.id === id);
                if (!variant) fail('image_not_found', 'Review packet image does not belong to this round.', 404);
                const file = await imageFile(base, state, id);
                const references = [];
                for (const referenceId of variant.referenceIds) {
                    const source = findImage(state, referenceId);
                    references.push({ imageId: referenceId, imageHash: source.variant.sha256,
                        file: await imageFile(base, state, referenceId) });
                }
                images.push({ imageId: id, title: variant.title, attemptId: variant.successfulAttemptId,
                    imageHash: variant.sha256, file, width: variant.width, height: variant.height, references });
            }
            return { projectId, roundId: round.id, revision: state.revision, brief: state.brief,
                criteria: copy(round.agentReview.criteria), evidence: copy(round.agentReview.evidence),
                policyHash: round.agentReview.policyHash,
                specification: copy(round.activeSpecificationSnapshot ?? round.specificationSnapshot), images,
                instructions: 'Inspect actual saved images. Evidence locators are agent-supplied citations, not automatically fetched or verified. No prompts, prior scores, or builder arguments are included. Record pass/fail/blocked per criterion; never human ratings or approval.' };
        });
    }

    async function recordAgentReview(projectId, input = {}) {
        plain(input, 'Agent review results');
        return locked(projectId, async (base, state) => {
            revision(state, input.expectedRevision);
            const round = reviewableRound(state, input.roundId);
            if (!round.agentReview) fail('review_not_configured', 'Configure review before recording agent findings.', 409);
            if (round.agentReview.status === 'cancelled') fail('review_stopped', 'The review has been stopped.', 409);
            if (!Array.isArray(input.reviews) || !input.reviews.length || input.reviews.length > 5
                || new Set(input.reviews.map((item) => item?.imageId)).size !== input.reviews.length) {
                fail('invalid_input', 'Record 1-5 distinct image reviews.');
            }
            const reports = input.reviews.map((item) => validateAgentReport(item, round.agentReview));
            for (const report of reports) {
                const variant = round.variants.find((item) => item.id === report.imageId);
                if (!variant || variant.status !== 'succeeded' || variant.successfulAttemptId !== report.attemptId
                    || variant.sha256 !== report.imageHash) {
                    fail('review_image_conflict', 'Review must match the current successful attempt and image hash.', 409);
                }
                if (latestAgentReview(variant)) fail('review_exists', 'This attempt already has immutable agent findings; do not rejudge it to reset progress.', 409);
                await imageFile(base, state, variant.id);
            }
            const artifacts = [];
            for (const report of reports) {
                Object.assign(report, { id: `review-${randomUUID()}`, actor: 'agent-review', createdAt: now(), policyHash: round.agentReview.policyHash });
                const variant = round.variants.find((item) => item.id === report.imageId);
                if (variant.reviewScopeId) report.scopeId = variant.reviewScopeId;
                applyAgentReport(variant, report);
                delete variant.pendingRepair;
                delete variant.pendingUserRevision;
                artifacts.push({ path: path.join('rounds', round.id, 'agent-reviews', `${report.id}.json`), content: json(report) });
            }
            refreshAgentReview(round);
            const selections = await presentBestReviewedAttempts(base, state, round);
            await commit(base, state, 'agent-review-recorded', { roundId: round.id, reviewIds: reports.map((item) => item.id), selections }, artifacts);
            return copy(state);
        });
    }

    async function selectBestReviewedAttempts(projectId, input = {}) {
        plain(input, 'Best reviewed attempts');
        return locked(projectId, async (base, state) => {
            revision(state, input.expectedRevision);
            const round = reviewableRound(state, input.roundId);
            if (!round.agentReview || !agentReviewFinished(round)) {
                fail('agent_review_pending', 'Select presentation attempts only after the bounded review has finished.', 409);
            }
            if (state.feedbackDrafts[round.id]) fail('review_busy', 'Do not replace images after human feedback editing has begun.', 409);
            await verifyCompleteRound(base, state, round);
            const selections = await presentBestReviewedAttempts(base, state, round);
            if (selections.length) await commit(base, state, 'best-reviewed-attempts-selected', { roundId: round.id, selections });
            return copy(state);
        });
    }

    async function prepareImageRepairs(projectId, input = {}) {
        plain(input, 'Image repairs');
        return locked(projectId, async (base, state) => {
            revision(state, input.expectedRevision);
            const round = reviewableRound(state, input.roundId);
            if (!round.agentReview) fail('review_not_configured', 'Repairs require a bounded agent review policy.', 409);
            if (round.variants.some((variant) => variant.status === 'generating') || state.feedbackDrafts[round.id]) {
                fail('review_busy', 'Do not replace images during generation or after human feedback editing has begun.', 409);
            }
            if (!Array.isArray(input.repairs) || !input.repairs.length || input.repairs.length > 5
                || new Set(input.repairs.map((item) => item?.imageId)).size !== input.repairs.length) {
                fail('invalid_input', 'Prepare 1-5 distinct repairs for failed variants.');
            }
            const artifacts = [];
            for (const item of input.repairs) {
                plain(item, 'Repair');
                const variant = round.variants.find((image) => image.id === item.imageId);
                const review = variant && latestAgentReview(variant);
                if (round.agentReview.status === 'cancelled' || variant?.reviewStatus !== 'needs-repair'
                    || !review || review.id !== item.reviewId) {
                    fail('repair_not_allowed', 'Only current failed, uncapped agent findings permit a repair; passed or blocked images stay unchanged.', 409);
                }
                const failed = review.results.filter((result) => result.status === 'fail').map((result) => result.checkId);
                if (!Array.isArray(item.addresses) || !item.addresses.length
                    || new Set(item.addresses).size !== item.addresses.length || !item.addresses.every((id) => failed.includes(id))) {
                    fail('invalid_input', 'A repair must address distinct failed criterion IDs from its review.');
                }
                const prompt = text(item.prompt, 'Revised prompt');
                if (prompt === variant.prompt) fail('invalid_input', 'A repair must change the prompt based on observed defects.');
                await imageFile(base, state, variant.id);
                const repair = { id: `repair-${randomUUID()}`, imageId: variant.id, reviewId: review.id,
                    fromAttemptId: variant.successfulAttemptId, fromImageHash: variant.sha256,
                    previousPrompt: variant.prompt, prompt, rationale: text(item.rationale, 'Repair rationale', 8000),
                    addresses: [...item.addresses], createdAt: now() };
                Object.assign(variant, { prompt, status: 'pending', imagePath: null, successfulAttemptId: null,
                    sha256: null, pendingRepair: repair });
                delete variant.error;
                artifacts.push({ path: path.join('rounds', round.id, 'repairs', `${repair.id}.json`), content: json(repair) });
            }
            summarizeRound(round);
            await commit(base, state, 'image-repairs-prepared', { roundId: round.id }, artifacts);
            return copy(state);
        });
    }

    async function stopAgentReview(projectId, input = {}) {
        plain(input, 'Stop agent review');
        return locked(projectId, async (base, state) => {
            revision(state, input.expectedRevision);
            const round = reviewableRound(state, input.roundId);
            if (!round.agentReview || agentReviewFinished(round)) fail('review_not_active', 'Only an active review can be stopped.', 409);
            if (round.variants.some((variant) => variant.status === 'generating')) {
                fail('review_busy', 'Wait for the in-flight paid requests to settle before stopping; do not discard uncertain outcomes.', 409);
            }
            for (const variant of round.variants) {
                if (variant.status === 'succeeded') continue;
                await restoreSavedAttempt(base, round, variant);
                delete variant.pendingRepair;
            }
            for (const variant of round.variants) {
                variant.reviewStatus = latestAgentReview(variant)?.verdict === 'passed' ? 'passed' : 'cancelled';
            }
            Object.assign(round.agentReview, { status: 'cancelled', stoppedAt: now(), reason: text(input.reason, 'Stop reason', 8000) });
            summarizeRound(round);
            const selections = await presentBestReviewedAttempts(base, state, round);
            await commit(base, state, 'agent-review-stopped', { roundId: round.id, reason: round.agentReview.reason, selections });
            return copy(state);
        });
    }

    /**
     * Explicit full-draft replacement, not an autosave or merge. Drafts may be
     * saved during generation but never count as feedback or change approvals.
     */
    async function saveFeedbackDraft(projectId, input = {}) {
        plain(input, 'Feedback draft');
        if (Object.keys(input).some((key) => !['expectedRevision', 'roundId', 'ratings', 'overall'].includes(key))) {
            fail('invalid_draft', 'Feedback drafts accept only expectedRevision, roundId, ratings, and overall; no actor or approval decision.');
        }
        return locked(projectId, async (base, state) => {
            revision(state, input.expectedRevision);
            const round = findRound(state, input.roundId);
            if (state.feedback.some((item) => item.roundId === round.id)) {
                fail('feedback_exists', 'Submitted feedback is immutable; its round no longer accepts drafts.', 409);
            }
            if (state.rounds.at(-1)?.id !== round.id || state.phase !== round.kind) {
                fail('round_not_current', 'Only the current unsubmitted round accepts feedback drafts.', 409);
            }
            if (!agentReviewFinished(round)) fail('agent_review_pending', 'Finish or explicitly stop the optional agent review before editing human ratings.', 409);
            const ratings = validateRatings(round, input.ratings, { partial: true });
            const overall = input.overall === undefined ? '' : input.overall;
            if (typeof overall !== 'string' || overall.length > 32000) {
                fail('invalid_draft', 'Draft overall feedback must be text of at most 32000 characters.');
            }
            const draft = {
                roundId: round.id, ratings, overall: overall.trim(), revision: state.revision + 1,
                createdAt: state.feedbackDrafts[round.id]?.createdAt ?? now(), updatedAt: now(),
            };
            state.feedbackDrafts[round.id] = draft;
            await commit(base, state, 'feedback-draft-saved', { roundId: round.id, draftRevision: draft.revision });
            return copy(state);
        });
    }

    async function recordFeedback(projectId, input = {}) {
        plain(input, 'Feedback');
        return locked(projectId, async (base, state) => {
            revision(state, input.expectedRevision);
            const round = findRound(state, input.roundId);
            if (state.feedback.some((feedback) => feedback.roundId === round.id)) {
                fail('feedback_exists', 'This round already has immutable feedback.', 409);
            }
            if (round.status !== 'complete' || state.rounds.at(-1)?.id !== round.id) {
                fail('round_incomplete', 'Feedback requires the current round and all five completed images.', 409);
            }
            if (!agentReviewFinished(round)) fail('agent_review_pending', 'Agent review is still pending. Its findings never substitute for human feedback.', 409);
            if (!['human', 'ai-test'].includes(input.actor) || (input.actor === 'ai-test' && !state.aiTestMode)) {
                fail('invalid_actor', 'AI-authored feedback requires a project explicitly created in AI test mode.', 403);
            }
            if (!['iterate', round.kind === 'exploration' ? 'approve-direction' : 'approve-materials'].includes(input.decision)) {
                fail('invalid_decision', 'Feedback decision does not match this round kind.');
            }
            const ratings = validateRatings(round, input.ratings);
            const selected = ratings.filter((rating) => rating.selected).map((rating) => rating.imageId);
            if (input.decision !== 'iterate' && !selected.length) fail('selection_required', 'Select at least one image for approval.');
            for (const imageId of selected) await imageFile(base, state, imageId);
            if (input.decision === 'approve-materials') {
                if (!state.specification || !Number.isSafeInteger(state.specificationRevision)) {
                    fail('specification_required', 'Material approval requires a saved canonical specification.', 409);
                }
                await verifyCompleteRound(base, state, round);
            }
            const feedback = {
                id: `feedback-${randomUUID()}`, roundId: round.id, actor: input.actor,
                ratings, overall: text(input.overall, 'Overall feedback'), decision: input.decision,
                revision: state.revision + 1, createdAt: now(),
                draftRevision: state.feedbackDrafts[round.id]?.revision ?? null,
                reviewedImages: round.variants.map((variant) => ({
                    imageId: variant.id, attemptId: variant.successfulAttemptId, imageHash: variant.sha256,
                })),
            };
            state.feedback.push(feedback);
            delete state.feedbackDrafts[round.id];
            if (input.decision === 'approve-direction') {
                state.approvedDirectionIds = selected;
                state.phase = 'materials';
            } else if (input.decision === 'approve-materials') {
                // Corrections are approval context, never retroactive inputs to
                // the round's immutable generation specification snapshot.
                Object.assign(feedback, {
                    reviewedProjectRevision: state.revision,
                    approvedSpecificationRevision: state.specificationRevision,
                    approvedSpecificationHash: digest(json(state.specification)),
                    generationSpecificationRevision: round.specificationRevision,
                });
                state.approvedMaterialIds = selected;
                state.phase = 'handoff';
            }
            await commit(base, state, 'feedback-recorded', {
                feedbackId: feedback.id, roundId: round.id, actor: feedback.actor, decision: feedback.decision,
            }, [{ path: path.join('feedback', `${feedback.id}.json`), content: json(feedback) }]);
            return copy(state);
        });
    }

    async function approveMaterialCampaign(projectId, input = {}) {
        plain(input, 'Campaign approval');
        if (input.actor !== 'human' || input.source !== 'local-browser' || input.materialsConfirmed !== true) {
            fail('invalid_actor', 'Campaign approval requires explicit human confirmation in the local canvas.', 403);
        }
        return locked(projectId, async (base, state) => {
            revision(state, input.expectedRevision);
            const campaign = state.materialCampaign;
            const current = state.rounds.at(-1);
            if (state.aiTestMode || state.phase !== 'materials' || !campaign || campaign.id !== input.campaignId
                || current?.campaignId !== campaign.id || state.approvedMaterialIds.length
                || !state.specification || !Number.isSafeInteger(state.specificationRevision)) {
                fail('campaign_conflict', 'Approve a current human-directed material campaign before handoff.', 409);
            }
            const rounds = state.rounds.filter((round) => round.campaignId === campaign.id);
            if (rounds.some((round) => state.feedback.some((item) => item.roundId === round.id)
                || state.feedbackDrafts[round.id])) {
                fail('review_busy', 'Preserve existing material feedback and drafts; resolve them before campaign approval.', 409);
            }
            for (const round of rounds) {
                if (round.agentReview && !['passed', 'capped'].includes(round.agentReview.status)) {
                    fail('agent_review_pending', 'Every campaign review must finish; blocked or cancelled reviews need resolution.', 409);
                }
                await verifyCompleteRound(base, state, round);
                if (round.agentReview && round.variants.some((variant) => {
                    const best = bestReviewedAttempt(variant);
                    return !best || best.attempt.id !== variant.successfulAttemptId || best.attempt.sha256 !== variant.sha256;
                })) {
                    fail('image_changed', 'Select the best reviewed saved attempts before approving the displayed campaign.', 409);
                }
            }
            const variants = rounds.flatMap((round) => round.variants);
            const reviewedImages = campaign.scenarios.map((scenario) => {
                const matches = variants.filter((variant) => variant.scenarioId === scenario.scenarioId);
                if (matches.length !== 1) fail('scenario_conflict', 'Every campaign scenario requires exactly one saved reference.', 409);
                const variant = matches[0];
                return { scenarioId: scenario.scenarioId, imageId: variant.id,
                    attemptId: variant.successfulAttemptId, imageHash: variant.sha256 };
            });
            if (variants.length !== reviewedImages.length || !Array.isArray(input.reviewedImages)
                || input.reviewedImages.length !== reviewedImages.length
                || reviewedImages.some((image, index) => Object.entries(image).some(([key, value]) => input.reviewedImages[index]?.[key] !== value))) {
                fail('image_changed', 'Confirm the exact complete reference set currently displayed in the canvas.', 409);
            }
            const feedback = {
                id: `feedback-${randomUUID()}`, roundId: current.id, campaignId: campaign.id,
                actor: 'human', source: 'local-browser', approvalKind: 'campaign-reference-set',
                ratings: [], overall: 'Explicitly approved the complete displayed campaign reference set; no numeric ratings supplied.',
                decision: 'approve-materials', materialsConfirmed: true, reviewedImages,
                reviewedProjectRevision: state.revision, revision: state.revision + 1, createdAt: now(),
                approvedSpecificationRevision: state.specificationRevision,
                approvedSpecificationHash: digest(json(state.specification)),
                generationSpecificationRevision: current.specificationRevision,
            };
            state.feedback.push(feedback);
            state.approvedMaterialIds = reviewedImages.map((image) => image.imageId);
            state.phase = 'handoff';
            await commit(base, state, 'material-campaign-approved', {
                feedbackId: feedback.id, campaignId: campaign.id, reviewedImages,
            }, [{ path: path.join('feedback', `${feedback.id}.json`), content: json(feedback) }]);
            return copy(state);
        });
    }

    async function saveSpecification(projectId, input = {}) {
        plain(input, 'Specification');
        return locked(projectId, async (base, state) => {
            revision(state, input.expectedRevision);
            if (state.phase !== 'materials' || !state.approvedDirectionIds.length) {
                fail('direction_required', 'Specification changes require an approved direction and a project not yet handed off.', 409);
            }
            const latest = state.rounds.at(-1);
            if (latest?.kind === 'materials') await verifyCompleteRound(base, state, latest);
            const styleGuide = text(input.styleGuide, 'Style guide', 200000);
            plain(input.scene, 'Canonical scene');
            plain(input.acceptance, 'Acceptance criteria');
            if (!Object.keys(input.scene).length || !Object.keys(input.acceptance).length
                || !Array.isArray(input.scenarios) || !input.scenarios.length || input.scenarios.length > 100
                || input.scenarios.some((item) => !item || typeof item !== 'object' || Array.isArray(item) || !Object.keys(item).length)) {
                fail('invalid_specification', 'Scene, acceptance, and up to 100 scenario objects must be nonempty.');
            }
            const specification = jsonValue({
                styleGuide, scene: input.scene, scenarios: input.scenarios, acceptance: input.acceptance,
            }, 'Specification', 1024 * 1024);
            state.specification = specification;
            state.specificationRevision = state.revision + 1;
            await commit(base, state, 'specification-saved', { specificationRevision: state.specificationRevision }, [
                { path: path.join('approved', 'style-guide.md'), content: `${styleGuide}\n`, mutable: true },
                { path: path.join('scene', 'scene.json'), content: json(specification.scene), mutable: true },
                { path: path.join('scene', 'scenarios.json'), content: json(specification.scenarios), mutable: true },
                { path: path.join('approved', 'acceptance.json'), content: json(specification.acceptance), mutable: true },
                { path: path.join('specifications', `revision-${state.specificationRevision}.json`), content: json(specification) },
            ]);
            return copy(state);
        });
    }

    async function resolveImage(projectId, imageId) {
        return locked(projectId, async (base, state) => imageFile(base, state, imageId));
    }

    async function resolveAttempt(projectId, imageId, attemptId) {
        return locked(projectId, async (base, state) => {
            const { round, variant } = findImage(state, imageId);
            return attemptFile(base, round, variant, attemptId);
        });
    }

    return Object.freeze({
        openProject, getState, planRound, generateRound, saveFeedbackDraft, recordFeedback, approveMaterialCampaign,
        saveSpecification, resolveImage, preflight,
        configureAgentReview, amendAgentReviewBudget, authorizeMaterialCampaign, extendMaterialCampaign, reviseMaterialRound, reassessMaterialCampaign,
        getAgentReviewPacket, recordAgentReview, selectBestReviewedAttempts, prepareImageRepairs, stopAgentReview, resolveAttempt,
        get settings() { return currentSettings(); },
    });
}
