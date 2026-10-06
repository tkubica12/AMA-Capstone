import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fsPromises from 'node:fs/promises';
import { mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { hostname } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { deflateSync } from 'node:zlib';
import { createWorkbench } from './core.mjs';
import { bestReviewedAttempt, latestAgentReview } from './agent-review.mjs';
import { DEFAULT_SETTINGS, FoundryError } from './foundry.mjs';

function png() {
    function chunk(type, content) {
        const buffer = Buffer.alloc(content.length + 12);
        buffer.writeUInt32BE(content.length);
        buffer.write(type, 4);
        content.copy(buffer, 8);
        let crc = 0xffffffff;
        for (const byte of buffer.subarray(4, -4)) {
            crc ^= byte;
            for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
        }
        buffer.writeUInt32BE((crc ^ 0xffffffff) >>> 0, buffer.length - 4);
        return buffer;
    }
    const header = Buffer.alloc(13);
    header.writeUInt32BE(1024);
    header.writeUInt32BE(1024, 4);
    header[8] = 8;
    header[9] = 6;
    return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
        chunk('IDAT', deflateSync(Buffer.alloc((1024 * 4 + 1) * 1024))), chunk('IEND', Buffer.alloc(0)),
    ]);
}

const buffer = png();
const imageSettings = { ...DEFAULT_SETTINGS, size: '1024x1024' };
const plan = (expectedRevision, options = {}) => ({
    expectedRevision, kind: 'exploration', rationale: 'Compare five intentionally distinct visual languages.',
    variants: Array.from({ length: 5 }, (_, index) => ({
        title: `Direction ${index + 1}`, prompt: `Deliberate architectural direction ${index + 1}`, referenceIds: [],
    })), ...options,
});
const feedback = (state, options = {}) => ({
    expectedRevision: state.revision, roundId: state.rounds.at(-1).id,
    actor: 'human', decision: 'iterate', overall: 'Keep the canonical layout; improve the materials.',
    ratings: state.rounds.at(-1).variants.map((variant, index) => ({
        imageId: variant.id, score: index + 5, likes: 'Clear volume', dislikes: 'Too dark', selected: index === 0,
    })), ...options,
});
const specification = (expectedRevision) => ({
    expectedRevision, styleGuide: '# Style guide\nStone, warm wood, and soft light.',
    scene: { origin: [0, 0, 0], units: 'meters', zones: [{ id: 'atrium', position: [0, 0, 0] }] },
    scenarios: [{ id: 'visitor-arrival', steps: ['Enter', 'Find reception'] }],
    acceptance: { accessibility: ['Step-free route'], consistency: ['Use canonical coordinates'] },
});

async function fixture(t, generate, projectOptions = {}) {
    const root = path.resolve('.github', 'extensions', 'design-workbench', '.test-artifacts', `core-${randomUUID()}`);
    await mkdir(root, { recursive: true });
    t.after(() => rm(root, { recursive: true, force: true }));
    const calls = [];
    const provider = {
        settings: imageSettings,
        async generate(request) {
            calls.push(request);
            return generate ? generate(request, calls.length)
                : { buffer, extension: 'png', usage: { output_tokens: 12 }, requestId: `request-${calls.length}` };
        },
    };
    const service = await createWorkbench({ root, provider });
    const state = await service.openProject({
        projectId: 'test-design', title: 'Atrium design', brief: 'Explore a coherent visitor center.',
        ...projectOptions,
    });
    return { root, service, state, calls, provider, base: path.join(root, '.design-workbench', 'projects', state.projectId) };
}

async function completeExploration(f) {
    const planned = await f.service.planRound(f.state.projectId, plan(f.state.revision));
    return f.service.generateRound(f.state.projectId, { roundId: planned.rounds[0].id });
}

async function planMaterials(f, actor = 'human') {
    let state = await completeExploration(f);
    state = await f.service.recordFeedback(state.projectId, feedback(state, { decision: 'approve-direction', actor }));
    state = await f.service.saveSpecification(state.projectId, specification(state.revision));
    const input = plan(state.revision, { kind: 'materials' });
    for (const variant of input.variants) variant.referenceIds = [...state.approvedDirectionIds];
    return f.service.planRound(state.projectId, input);
}

test('strict project IDs and persisted reopening never overwrite original fields or AI provenance', async (t) => {
    const f = await fixture(t);
    for (const projectId of ['../escape', '..\\escape', '/root', 'C:\\outside', '-first', 'CAPS', '', 'a'.repeat(65)]) {
        await assert.rejects(f.service.openProject({ projectId, title: 'x', brief: 'x' }), { code: 'invalid_id' });
        await assert.rejects(f.service.getState(projectId), { code: 'invalid_id' });
    }
    const second = await createWorkbench({ root: f.root, provider: f.provider });
    const reopened = await second.openProject({
        projectId: f.state.projectId, title: 'Replaced', brief: 'Replaced', aiTestMode: true,
    });
    assert.deepEqual(reopened, f.state);
    assert.equal(reopened.aiTestMode, false);
    assert.equal((await f.service.getState(f.state.projectId)).revision, 1);
    await assert.rejects(f.service.resolveImage(f.state.projectId, '..\\outside'), { code: 'invalid_id' });
    await assert.rejects(f.service.getState('does-not-exist'), { code: 'project_not_found' });
});

test('createOnly rejects matching and mismatching collisions without changing brief, title or provenance', async (t) => {
    const f = await fixture(t);
    for (const input of [
        { title: f.state.title, brief: f.state.brief, aiTestMode: f.state.aiTestMode },
        { title: 'Different title', brief: f.state.brief, aiTestMode: true },
        { title: f.state.title, brief: 'Different brief', aiTestMode: true },
        { title: 'Different title', brief: 'Different brief', aiTestMode: false },
    ]) {
        await assert.rejects(f.service.openProject({
            projectId: f.state.projectId, createOnly: true, ...input,
        }), { code: 'project_exists', status: 409 });
        assert.deepEqual(await f.service.getState(f.state.projectId), f.state);
    }
    const reopened = await f.service.openProject({
        projectId: f.state.projectId, title: 'Ignored', brief: 'Ignored', aiTestMode: true, createOnly: false,
    });
    assert.deepEqual(reopened, f.state);
    for (const createOnly of ['true', 1, null, {}]) {
        await assert.rejects(f.service.openProject({ projectId: f.state.projectId, createOnly }), { code: 'invalid_input' });
    }
    assert.equal(f.calls.length, 0);
});

test('concurrent local createOnly calls create one project and reject the other', async (t) => {
    const f = await fixture(t);
    const other = await createWorkbench({ root: f.root, provider: f.provider });
    const first = { projectId: 'new-local-project', title: 'First title', brief: 'First brief', aiTestMode: false, createOnly: true };
    const second = { ...first, title: 'Second title', brief: 'Second brief', aiTestMode: true };
    const results = await Promise.allSettled([f.service.openProject(first), other.openProject(second)]);
    const created = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter((result) => result.status === 'rejected');
    assert.equal(created.length, 1);
    assert.equal(rejected.length, 1);
    assert.equal(rejected[0].reason.code, 'project_exists');
    assert.equal(rejected[0].reason.status, 409);
    assert.equal(created[0].value.revision, 1);
    assert.deepEqual(await other.getState(first.projectId), created[0].value);
    const auditFile = path.join(f.root, '.design-workbench', 'projects', first.projectId, 'events.jsonl');
    assert.equal((await readFile(auditFile, 'utf8')).trim().split('\n').length, 1);
});

test('concurrent cross-process createOnly calls preserve exactly one original project', async (t) => {
    const f = await fixture(t);
    const moduleUrl = pathToFileURL(path.resolve('.github', 'extensions', 'design-workbench', 'core.mjs')).href;
    const code = `
        import { createWorkbench } from ${JSON.stringify(moduleUrl)};
        const service = await createWorkbench({ root: process.argv[1], provider: {
            settings: ${JSON.stringify(imageSettings)}, generate: async () => { throw new Error('not called'); }
        } });
        try {
            const state = await service.openProject({
                projectId: 'new-process-project', title: process.argv[2], brief: process.argv[2] + ' brief',
                aiTestMode: process.argv[3] === 'true', createOnly: true
            });
            process.stdout.write(JSON.stringify({ state }));
        } catch (error) { process.stdout.write(JSON.stringify({ error: error.code, status: error.status })); }
    `;
    const results = await Promise.all([
        childRun(code, [f.root, 'First process', 'false']),
        childRun(code, [f.root, 'Second process', 'true']),
    ]);
    assert.ok(results.every((result) => result.code === 0), JSON.stringify(results));
    const responses = results.map((result) => JSON.parse(result.stdout));
    const created = responses.filter((result) => result.state);
    const rejected = responses.filter((result) => result.error);
    assert.equal(created.length, 1);
    assert.deepEqual(rejected, [{ error: 'project_exists', status: 409 }]);
    const persisted = await f.service.getState('new-process-project');
    assert.deepEqual(persisted, created[0].state);
    assert.equal(persisted.revision, 1);
    assert.equal(persisted.brief, `${persisted.title} brief`);
    assert.equal(persisted.aiTestMode, persisted.title === 'Second process');
});

test('planning is immutable, requires exactly five distinct variants, and makes no provider calls', async (t) => {
    const f = await fixture(t);
    for (const count of [0, 4, 6]) {
        const input = plan(f.state.revision);
        input.variants = Array.from({ length: count }, (_, i) => ({ title: `name ${i}`, prompt: `prompt ${i}`, referenceIds: [] }));
        await assert.rejects(f.service.planRound(f.state.projectId, input), { code: 'invalid_variants' });
    }
    const duplicate = plan(f.state.revision);
    duplicate.variants[1].title = duplicate.variants[0].title.toUpperCase();
    await assert.rejects(f.service.planRound(f.state.projectId, duplicate), { code: 'duplicate_variant' });
    const badRef = plan(f.state.revision);
    badRef.variants[0].referenceIds = ['image-does-not-exist'];
    await assert.rejects(f.service.planRound(f.state.projectId, badRef), { code: 'image_not_found' });
    const state = await f.service.planRound(f.state.projectId, plan(f.state.revision));
    assert.equal(f.calls.length, 0);
    assert.equal(state.rounds[0].variants.length, 5);
    assert.equal(state.rounds[0].status, 'planned');
    const saved = JSON.parse(await readFile(path.join(f.base, 'rounds', state.rounds[0].id, 'plan.json')));
    assert.deepEqual(saved.settings, imageSettings);
    assert.equal(saved.feedbackUsedRevision, null);
    await assert.rejects(f.service.planRound(f.state.projectId, plan(state.revision)), { code: 'feedback_required' });
    await assert.rejects(f.service.resolveImage(f.state.projectId, state.rounds[0].variants[0].id), { code: 'image_not_ready' });
});

test('per-round user model, size and quality are snapshotted without modifying defaults', async (t) => {
    const f = await fixture(t);
    f.provider.settings = { ...DEFAULT_SETTINGS };
    assert.deepEqual(f.service.settings, DEFAULT_SETTINGS);
    const exposed = f.service.settings;
    exposed.deployment = 'must-not-change-defaults';
    exposed.quality = 'low';
    assert.deepEqual(f.service.settings, DEFAULT_SETTINGS);
    const overrides = { model: 'user-selected-image-deployment', size: '1024x1024', quality: 'high' };
    const expected = { ...DEFAULT_SETTINGS, deployment: overrides.model, size: overrides.size, quality: overrides.quality };
    const planned = await f.service.planRound(f.state.projectId, plan(f.state.revision, { settings: overrides }));
    assert.deepEqual(planned.rounds[0].settings, expected);
    assert.deepEqual(f.provider.settings, DEFAULT_SETTINGS);
    assert.deepEqual(f.service.settings, DEFAULT_SETTINGS);
    assert.equal(f.calls.length, 0);
    overrides.model = 'changed-after-plan';
    overrides.quality = 'low';
    const persisted = JSON.parse(await readFile(path.join(f.base, 'rounds', planned.rounds[0].id, 'plan.json')));
    assert.deepEqual(persisted.settings, expected);
    const reloaded = await createWorkbench({ root: f.root, provider: f.provider });
    let complete = await reloaded.generateRound(planned.projectId, { roundId: planned.rounds[0].id });
    assert.equal(complete.rounds[0].status, 'complete');
    assert.equal(f.calls.length, 5);
    assert.ok(f.calls.every((request) => JSON.stringify(request.settings) === JSON.stringify(expected)));
    assert.deepEqual(reloaded.settings, DEFAULT_SETTINGS);
    complete = await reloaded.recordFeedback(complete.projectId, feedback(complete));
    const next = await reloaded.planRound(complete.projectId, plan(complete.revision));
    assert.deepEqual(next.rounds[1].settings, DEFAULT_SETTINGS);
    assert.deepEqual(next.rounds[0].settings, expected);
});

test('round overrides reject endpoint, authentication and unsupported fields instead of ignoring them', async (t) => {
    const f = await fixture(t);
    for (const settings of [
        { endpoint: DEFAULT_SETTINGS.endpoint }, { auth: 'azure-cli' },
        { tenantId: null }, { deployment: 'bypass-model-field' }, { n: 1 }, { outputFormat: 'png' },
        { apiVersion: 'preview' }, { apiKey: 'do-not-store' },
        { model: '' }, { model: 'unsafe/model' }, { model: 'model;whoami' },
        { model: 123 }, { model: null }, { model: undefined },
        { size: '3840x3840' }, { size: 'auto' }, { quality: 'unsupported' },
        null, [], 'high',
    ]) {
        await assert.rejects(f.service.planRound(f.state.projectId, plan(f.state.revision, { settings })), { type: 'invalid_configuration' });
        assert.equal((await f.service.getState(f.state.projectId)).revision, f.state.revision);
        assert.deepEqual(f.service.settings, imageSettings);
    }
    const state = await f.service.planRound(f.state.projectId, plan(f.state.revision, { settings: { model: 'another-deployment' } }));
    assert.deepEqual(state.rounds[0].settings, { ...imageSettings, deployment: 'another-deployment' });
    assert.equal(f.calls.length, 0);
});

test('service settings getter exposes safe provider configuration errors without requesting credentials', async (t) => {
    const f = await fixture(t);
    Object.defineProperty(f.provider, 'settings', {
        get() { throw new Error('credential-material-must-not-escape'); },
    });
    assert.throws(() => f.service.settings, (error) => {
        assert.equal(error.code, 'invalid_provider');
        assert.equal(error.message.includes('credential-material'), false);
        return true;
    });
    assert.equal(f.calls.length, 0);
});

test('stale revision and parallel service mutations cannot lose an update', async (t) => {
    const f = await fixture(t);
    const other = await createWorkbench({ root: f.root, provider: f.provider });
    const results = await Promise.allSettled([
        f.service.planRound(f.state.projectId, plan(f.state.revision)),
        other.planRound(f.state.projectId, plan(f.state.revision)),
    ]);
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(results.find((result) => result.status === 'rejected').reason.code, 'revision_conflict');
    assert.equal((await other.getState(f.state.projectId)).rounds.length, 1);
    await assert.rejects(other.planRound(f.state.projectId, plan(1)), { code: 'revision_conflict' });
});

test('partial feedback drafts persist and reopen as plain JSON without approving or submitting', async (t) => {
    const f = await fixture(t);
    assert.deepEqual(f.state.feedbackDrafts, {});
    const planned = await f.service.planRound(f.state.projectId, plan(f.state.revision));
    const round = planned.rounds[0];
    const saved = await f.service.saveFeedbackDraft(planned.projectId, {
        expectedRevision: planned.revision, roundId: round.id,
        ratings: [
            { imageId: round.variants[0].id, score: null, likes: 'Warm palette', selected: true },
            { imageId: round.variants[1].id, dislikes: 'Needs a clearer silhouette' },
            { imageId: round.variants[2].id, score: 10 },
        ],
        overall: '',
    });
    const draft = saved.feedbackDrafts[round.id];
    assert.equal(saved.revision, planned.revision + 1);
    assert.equal(draft.revision, saved.revision);
    assert.deepEqual(draft.ratings.map((rating) => rating.score), [null, null, 10]);
    assert.equal(draft.overall, '');
    assert.equal(Object.hasOwn(draft, 'actor'), false);
    assert.equal(Object.hasOwn(draft, 'decision'), false);
    assert.equal(saved.phase, 'exploration');
    assert.deepEqual(saved.feedback, []);
    assert.deepEqual(saved.approvedDirectionIds, []);
    assert.deepEqual(saved.approvedMaterialIds, []);
    assert.equal(f.calls.length, 0);
    assert.deepEqual(JSON.parse(await readFile(path.join(f.base, 'project.json'))).feedbackDrafts[round.id], draft);
    const reloaded = await createWorkbench({ root: f.root, provider: f.provider });
    assert.deepEqual((await reloaded.getState(saved.projectId)).feedbackDrafts, saved.feedbackDrafts);
    assert.deepEqual((await reloaded.openProject({ projectId: saved.projectId })).feedbackDrafts, saved.feedbackDrafts);
    const cleared = await reloaded.saveFeedbackDraft(saved.projectId, {
        expectedRevision: saved.revision, roundId: round.id, ratings: [], overall: 'Fresh notes',
    });
    assert.deepEqual(cleared.feedbackDrafts[round.id].ratings, []);
    assert.equal(cleared.feedbackDrafts[round.id].createdAt, draft.createdAt);
    assert.equal(cleared.feedbackDrafts[round.id].overall, 'Fresh notes');
    const audit = (await readFile(path.join(f.base, 'events.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
    assert.equal(audit.at(-1).type, 'feedback-draft-saved');
    assert.equal(audit.at(-1).revision, cleared.revision);
});

test('drafts reject invalid partial ratings, spoofed provenance, foreign images, and stale revisions', async (t) => {
    const f = await fixture(t);
    const state = await f.service.planRound(f.state.projectId, plan(f.state.revision));
    const round = state.rounds[0];
    const base = {
        expectedRevision: state.revision, roundId: round.id, ratings: [], overall: '',
    };
    const rating = { imageId: round.variants[0].id, score: 8 };
    for (const bad of [
        { actor: 'human' }, { actor: 'ai-test' }, { decision: 'approve-direction' },
        { ratings: [rating, rating] }, { ratings: Array(5) },
        { ratings: [null] }, { ratings: [rating, ...round.variants.map((variant) => ({ imageId: variant.id }))] },
        { ratings: [{ ...rating, imageId: 'image-other-round' }] },
        { ratings: [{ ...rating, imageId: '..\\outside' }] },
        { ratings: [{ ...rating, selected: 'yes' }] }, { ratings: [{ ...rating, actor: 'human' }] },
        { ratings: [{ ...rating, likes: 123 }] }, { ratings: [{ ...rating, dislikes: 'x'.repeat(8001) }] },
        { overall: 123 }, { overall: null }, { overall: 'x'.repeat(32001) },
        ...[0, 11, -1, 4.5, '7', false, NaN].map((score) => ({ ratings: [{ ...rating, score }] })),
    ]) {
        await assert.rejects(f.service.saveFeedbackDraft(state.projectId, { ...base, ...bad }));
        assert.equal((await f.service.getState(state.projectId)).revision, state.revision);
    }
    const other = await createWorkbench({ root: f.root, provider: f.provider });
    const results = await Promise.allSettled([
        f.service.saveFeedbackDraft(state.projectId, { ...base, overall: 'First panel' }),
        other.saveFeedbackDraft(state.projectId, { ...base, overall: 'Second panel' }),
    ]);
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(results.find((result) => result.status === 'rejected').reason.code, 'revision_conflict');
    const saved = results.find((result) => result.status === 'fulfilled').value;
    assert.equal((await other.getState(state.projectId)).feedbackDrafts[round.id].overall, saved.feedbackDrafts[round.id].overall);
});

test('feedback submission removes its draft atomically while preserving submitted actor and draft revision', async (t) => {
    const f = await fixture(t);
    let state = await completeExploration(f);
    const roundId = state.rounds[0].id;
    state = await f.service.saveFeedbackDraft(state.projectId, {
        expectedRevision: state.revision, roundId, ratings: feedback(state).ratings, overall: 'Prepared notes',
    });
    const draftRevision = state.revision;
    await assert.rejects(f.service.planRound(state.projectId, plan(state.revision)), { code: 'feedback_required' });
    const invalidSubmission = feedback(state);
    invalidSubmission.ratings[0].score = null;
    await assert.rejects(f.service.recordFeedback(state.projectId, invalidSubmission), { code: 'invalid_ratings' });
    assert.equal((await f.service.getState(state.projectId)).feedbackDrafts[roundId].revision, draftRevision);
    state = await f.service.recordFeedback(state.projectId, feedback(state));
    assert.deepEqual(state.feedbackDrafts, {});
    assert.equal(state.feedback[0].actor, 'human');
    assert.equal(state.feedback[0].draftRevision, draftRevision);
    assert.deepEqual(JSON.parse(await readFile(path.join(f.base, 'project.json'))).feedbackDrafts, {});
    const submitted = JSON.parse(await readFile(path.join(f.base, 'feedback', `${state.feedback[0].id}.json`)));
    assert.deepEqual(submitted, state.feedback[0]);
    await assert.rejects(f.service.saveFeedbackDraft(state.projectId, {
        expectedRevision: state.revision, roundId, ratings: [], overall: 'Try to change submitted review',
    }), { code: 'feedback_exists' });
    state = await f.service.planRound(state.projectId, plan(state.revision));
    await assert.rejects(f.service.saveFeedbackDraft(state.projectId, {
        expectedRevision: state.revision, roundId: state.rounds[1].id,
        ratings: [{ imageId: state.rounds[0].variants[0].id, score: 9 }], overall: '',
    }), { code: 'invalid_ratings' });
});

test('older schema-version-one projects gain an empty draft map without changing their revision', async (t) => {
    const f = await fixture(t);
    const legacy = structuredClone(f.state);
    delete legacy.feedbackDrafts;
    await writeFile(path.join(f.base, 'project.json'), JSON.stringify(legacy));
    const state = await f.service.getState(legacy.projectId);
    assert.deepEqual(state.feedbackDrafts, {});
    assert.equal(state.revision, legacy.revision);
    const planned = await f.service.planRound(state.projectId, plan(state.revision));
    assert.deepEqual(planned.feedbackDrafts, {});
    assert.deepEqual(JSON.parse(await readFile(path.join(f.base, 'project.json'))).feedbackDrafts, {});
});

test('service preflight forwards read-only provider checks without generation or state changes', async (t) => {
    const f = await fixture(t);
    await assert.rejects(f.service.preflight(), { code: 'preflight_unsupported' });
    let preflights = 0;
    f.provider.preflight = async function () {
        preflights++;
        assert.equal(this, f.provider);
        return { ok: true, generated: false, auth: 'verified', settings: this.settings };
    };
    assert.equal((await f.service.preflight()).generated, false);
    assert.equal(preflights, 1);
    assert.equal(f.calls.length, 0);
    assert.equal((await f.service.getState(f.state.projectId)).revision, f.state.revision);
});

test('partial success survives reload; explicit retry never repeats good slots; limit two in flight', async (t) => {
    let inFlight = 0;
    let maximum = 0;
    const failed = new Set();
    const f = await fixture(t, async ({ prompt }) => {
        inFlight++;
        maximum = Math.max(maximum, inFlight);
        try {
            await new Promise((resolve) => setTimeout(resolve, 15));
            if (prompt.endsWith('3') && !failed.has(prompt)) {
                failed.add(prompt);
                throw new FoundryError('rate_limited', 'Rate limited.', { status: 429 });
            }
            return { buffer, extension: 'png', usage: { output_tokens: 1 }, requestId: 'paid-request' };
        } finally { inFlight--; }
    });
    let state = await completeExploration(f);
    const round = state.rounds[0];
    assert.ok(maximum >= 1 && maximum <= 2);
    assert.equal(round.status, 'partial');
    assert.equal(round.variants.filter((variant) => variant.status === 'succeeded').length, 4);
    assert.equal(f.calls.length, 5);
    await assert.rejects(f.service.recordFeedback(state.projectId, feedback(state)), { code: 'round_incomplete' });
    const reloaded = await createWorkbench({ root: f.root, provider: f.provider });
    state = await reloaded.generateRound(state.projectId, { roundId: round.id });
    assert.equal(f.calls.length, 5);
    const goodPaths = state.rounds[0].variants.filter((variant) => variant.status === 'succeeded').map((variant) => variant.imagePath);
    state = await reloaded.generateRound(state.projectId, { roundId: round.id, retryFailed: true });
    assert.equal(state.rounds[0].status, 'complete');
    assert.equal(f.calls.length, 6);
    assert.equal(state.rounds[0].variants[2].attempts.length, 2);
    assert.deepEqual(state.rounds[0].variants.filter((variant) => variant.attempts.length === 1).map((variant) => variant.imagePath), goodPaths);
    await reloaded.generateRound(state.projectId, { roundId: round.id, retryFailed: true, acknowledgeUnknown: true });
    assert.equal(f.calls.length, 6);
    for (const variant of state.rounds[0].variants) {
        const file = await reloaded.resolveImage(state.projectId, variant.id);
        assert.ok(path.isAbsolute(file));
        assert.deepEqual(await readFile(file), buffer);
    }
    const immutablePlan = JSON.parse(await readFile(path.join(f.base, 'rounds', round.id, 'plan.json')));
    assert.ok(immutablePlan.variants.every((variant) => variant.status === 'pending'));
});

test('simultaneous generation panels and other projects cannot duplicate active calls or exceed two', async (t) => {
    let release;
    let started;
    const began = new Promise((resolve) => { started = resolve; });
    const gate = new Promise((resolve) => { release = resolve; });
    const f = await fixture(t, async () => {
        started();
        await gate;
        return { buffer, extension: 'png', usage: null, requestId: null };
    });
    const state = await f.service.planRound(f.state.projectId, plan(f.state.revision));
    const active = f.service.generateRound(state.projectId, { roundId: state.rounds[0].id });
    await began;
    const other = await createWorkbench({ root: f.root, provider: f.provider });
    const during = await other.generateRound(state.projectId, { roundId: state.rounds[0].id, retryFailed: true });
    assert.equal(during.rounds[0].status, 'generating');
    const newProject = await other.openProject({ projectId: 'second-design', title: 'Second', brief: 'Second project' });
    const secondPlan = await other.planRound(newProject.projectId, plan(newProject.revision));
    const second = await other.generateRound(newProject.projectId, { roundId: secondPlan.rounds[0].id });
    assert.equal(second.rounds[0].status, 'planned');
    assert.ok(f.calls.length <= 2);
    release();
    assert.equal((await active).rounds[0].status, 'complete');
    assert.equal(f.calls.length, 5);
});

test('unknown paid outcomes require both explicit retry and acknowledgement', async (t) => {
    let failures = 1;
    const f = await fixture(t, async ({ prompt }) => {
        if (prompt.endsWith('2') && failures--) throw new FoundryError('unknown_outcome', 'Unknown paid outcome.', { unknownOutcome: true });
        return { buffer, extension: 'png' };
    });
    let state = await completeExploration(f);
    assert.equal(state.rounds[0].variants[1].status, 'unknown');
    assert.equal(state.rounds[0].status, 'unknown');
    await f.service.generateRound(state.projectId, { roundId: state.rounds[0].id, acknowledgeUnknown: true });
    assert.equal(f.calls.length, 5);
    await assert.rejects(f.service.generateRound(state.projectId, { roundId: state.rounds[0].id, retryFailed: true }), { code: 'unknown_acknowledgement_required' });
    state = await f.service.generateRound(state.projectId, { roundId: state.rounds[0].id, retryFailed: true, acknowledgeUnknown: true });
    assert.equal(state.rounds[0].status, 'complete');
    assert.equal(state.rounds[0].variants[1].attempts[1].acknowledgedUnknown, true);
});

test('feedback validation, provenance, immutable submissions, and feedback-linked iteration', async (t) => {
    const f = await fixture(t);
    let state = await completeExploration(f);
    const bad = [
        { ratings: feedback(state).ratings.slice(0, 4) },
        { ratings: feedback(state).ratings.map((rating) => ({ ...rating, score: 1.1 })) },
        { ratings: feedback(state).ratings.map((rating) => ({ ...rating, score: 11 })) },
        { ratings: feedback(state).ratings.map((rating) => ({ ...rating, score: '7' })) },
        { ratings: feedback(state).ratings.map((rating) => ({ ...rating, selected: 'true' })) },
        { ratings: feedback(state).ratings.map((rating) => ({ ...rating, imageId: state.rounds[0].variants[0].id })) },
        { decision: 'approve-materials' }, { actor: 'robot' }, { actor: 'ai-test' },
        { decision: 'approve-direction', ratings: feedback(state).ratings.map((rating) => ({ ...rating, selected: false })) },
    ];
    for (const override of bad) await assert.rejects(f.service.recordFeedback(state.projectId, feedback(state, override)));
    assert.equal((await f.service.getState(state.projectId)).feedback.length, 0);
    state = await f.service.recordFeedback(state.projectId, feedback(state));
    const recorded = state.feedback[0];
    assert.equal(recorded.actor, 'human');
    assert.equal(state.phase, 'exploration');
    await assert.rejects(f.service.recordFeedback(state.projectId, feedback(state)), { code: 'feedback_exists' });
    const iteration = plan(state.revision);
    iteration.variants[0].referenceIds = [state.rounds[0].variants[0].id];
    state = await f.service.planRound(state.projectId, iteration);
    assert.equal(state.rounds[1].feedbackUsedRevision, recorded.revision);
    assert.equal(state.rounds[1].feedbackUsedId, recorded.id);
    assert.equal(state.rounds[1].variants[0].referenceLineage[0].sha256, state.rounds[0].variants[0].sha256);
    const persisted = JSON.parse(await readFile(path.join(f.base, 'feedback', `${recorded.id}.json`)));
    assert.deepEqual(persisted, recorded);
});

test('AI test actor is accepted only for explicitly created AI-test projects', async (t) => {
    const f = await fixture(t, undefined, { aiTestMode: true });
    const complete = await completeExploration(f);
    const state = await f.service.recordFeedback(complete.projectId, feedback(complete, { actor: 'ai-test', decision: 'approve-direction' }));
    assert.equal(state.feedback[0].actor, 'ai-test');
    assert.equal(state.aiTestMode, true);
    assert.equal(state.phase, 'materials');
});

test('direction approval, canonical specification, iterative materials, and current-image handoff', async (t) => {
    const f = await fixture(t);
    await assert.rejects(f.service.saveSpecification(f.state.projectId, specification(f.state.revision)), { code: 'direction_required' });
    await assert.rejects(f.service.planRound(f.state.projectId, plan(f.state.revision, { kind: 'materials' })), { code: 'phase_conflict' });
    let state = await completeExploration(f);
    state = await f.service.recordFeedback(state.projectId, feedback(state, { decision: 'approve-direction' }));
    const directionId = state.approvedDirectionIds[0];
    assert.equal(state.phase, 'materials');
    await assert.rejects(f.service.planRound(state.projectId, plan(state.revision, { kind: 'materials' })), { code: 'specification_required' });
    await assert.rejects(f.service.saveSpecification(state.projectId, { ...specification(state.revision), scene: {} }), { code: 'invalid_specification' });
    state = await f.service.saveSpecification(state.projectId, specification(state.revision));
    assert.match(await readFile(path.join(f.base, 'approved', 'style-guide.md'), 'utf8'), /warm wood/);
    assert.equal(JSON.parse(await readFile(path.join(f.base, 'scene', 'scene.json'))).units, 'meters');
    assert.equal(JSON.parse(await readFile(path.join(f.base, 'scene', 'scenarios.json'))).length, 1);
    assert.equal(JSON.parse(await readFile(path.join(f.base, 'approved', 'acceptance.json'))).accessibility[0], 'Step-free route');
    for (let index = 0; index < 2; index++) {
        const materialPlan = plan(state.revision, { kind: 'materials' });
        for (const variant of materialPlan.variants) variant.referenceIds = [directionId];
        state = await f.service.planRound(state.projectId, materialPlan);
        assert.deepEqual(state.rounds.at(-1).specificationSnapshot, state.specification);
        await assert.rejects(f.service.saveSpecification(state.projectId, specification(state.revision)), { code: 'round_incomplete' });
        state = await f.service.generateRound(state.projectId, { roundId: state.rounds.at(-1).id });
        if (index === 0) {
            state = await f.service.recordFeedback(state.projectId, feedback(state));
            state = await f.service.saveSpecification(state.projectId, specification(state.revision));
        }
    }
    assert.ok(f.calls.slice(5).every((request) => request.references.length === 1 && path.isAbsolute(request.references[0])));
    const incorrect = feedback(state, { decision: 'approve-materials' });
    incorrect.ratings[0].imageId = directionId;
    await assert.rejects(f.service.recordFeedback(state.projectId, incorrect), { code: 'invalid_ratings' });
    state = await f.service.recordFeedback(state.projectId, feedback(state, { decision: 'approve-materials' }));
    assert.equal(state.phase, 'handoff');
    assert.deepEqual(state.approvedDirectionIds, [directionId]);
    assert.deepEqual(state.approvedMaterialIds, [state.rounds.at(-1).variants[0].id]);
    await assert.rejects(f.service.saveSpecification(state.projectId, specification(state.revision)), { code: 'direction_required' });
    await assert.rejects(f.service.planRound(state.projectId, plan(state.revision, { kind: 'materials' })), { code: 'phase_conflict' });
    const reread = await (await createWorkbench({ root: f.root, provider: f.provider })).getState(state.projectId);
    assert.deepEqual(reread, state);
    const audit = (await readFile(path.join(f.base, 'events.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
    assert.deepEqual(audit.map((event) => event.revision), Array.from({ length: state.revision }, (_, index) => index + 1));
    assert.equal(new Set(audit.map((event) => event.id)).size, audit.length);
});

for (const actor of ['human', 'ai-test']) {
    test(`completed material corrections bind ${actor} approval without rewriting generation provenance`, async (t) => {
        const f = await fixture(t, undefined, { aiTestMode: actor === 'ai-test' });
        let state = await planMaterials(f, actor);
        const roundId = state.rounds.at(-1).id;
        state = await f.service.generateRound(state.projectId, { roundId });
        const originalRound = structuredClone(state.rounds.at(-1));
        const originalSpecification = structuredClone(state.specification);
        const originalPlan = await readFile(path.join(f.base, 'rounds', roundId, 'plan.json'));
        const staleApproval = feedback(state, { decision: 'approve-materials', actor });
        assert.equal(f.calls.length, 10);
        state = await f.service.saveSpecification(state.projectId, {
            expectedRevision: state.revision,
            styleGuide: `${state.specification.styleGuide}\nKeep the road outside the dome footprint.`,
            scene: { ...state.specification.scene, roadEndpoint: [7, 0, 4], domeCenter: [9, 0, 5] },
            scenarios: [...state.specification.scenarios, { id: 'road-clearance', steps: ['Inspect road/dome clearance'] }],
            acceptance: { ...state.specification.acceptance, minimumRoadDomeClearance: 1 },
        });
        assert.equal(state.phase, 'materials');
        assert.equal(state.feedback.length, 1);
        assert.deepEqual(state.rounds.at(-1), originalRound);
        assert.deepEqual(state.rounds.at(-1).specificationSnapshot, originalSpecification);
        assert.deepEqual(await readFile(path.join(f.base, 'rounds', roundId, 'plan.json')), originalPlan);
        assert.notEqual(state.specificationRevision, originalRound.specificationRevision);
        assert.equal(f.calls.length, 10);
        await assert.rejects(f.service.recordFeedback(state.projectId, staleApproval), { code: 'revision_conflict' });
        const approvedProjectRevision = state.revision;
        const approvedSpecificationRevision = state.specificationRevision;
        const approvedSpecification = structuredClone(state.specification);
        const archivedSpecification = await readFile(path.join(f.base, 'specifications', `revision-${approvedSpecificationRevision}.json`));
        state = await f.service.recordFeedback(state.projectId, feedback(state, { decision: 'approve-materials', actor }));
        const approval = state.feedback.at(-1);
        assert.equal(state.phase, 'handoff');
        assert.equal(approval.actor, actor);
        assert.equal(approval.reviewedProjectRevision, approvedProjectRevision);
        assert.equal(approval.approvedSpecificationRevision, approvedSpecificationRevision);
        assert.equal(approval.approvedSpecificationHash, createHash('sha256').update(archivedSpecification).digest('hex'));
        assert.equal(approval.generationSpecificationRevision, originalRound.specificationRevision);
        assert.deepEqual(state.rounds.at(-1), originalRound);
        assert.deepEqual(state.specification, approvedSpecification);
        assert.equal(f.calls.length, 10);
        assert.deepEqual(JSON.parse(await readFile(path.join(f.base, 'feedback', `${approval.id}.json`))), approval);
        await assert.rejects(f.service.saveSpecification(state.projectId, specification(state.revision)), { code: 'direction_required' });
        assert.deepEqual(JSON.parse(await readFile(path.join(f.base, 'scene', 'scene.json'))), approvedSpecification.scene);
        assert.ok(Array.isArray(JSON.parse(await readFile(path.join(f.base, 'scene', 'scenarios.json')))));
        assert.deepEqual(
            JSON.parse(await readFile(path.join(f.base, 'specifications', `revision-${originalRound.specificationRevision}.json`))),
            originalSpecification,
        );
        const reloaded = await createWorkbench({ root: f.root, provider: f.provider });
        assert.deepEqual(await reloaded.getState(state.projectId), state);
    });
}

test('material specification corrections reject planned, generating, partial and missing-image rounds', async (t) => {
    let blockMaterials = false;
    let arrivals = 0;
    let entered;
    let release;
    let failLast = true;
    const started = new Promise((resolve) => { entered = resolve; });
    const gate = new Promise((resolve) => { release = resolve; });
    const f = await fixture(t, async ({ prompt }) => {
        if (blockMaterials) {
            if (++arrivals === 2) entered();
            await gate;
            if (prompt.endsWith('5') && failLast) {
                failLast = false;
                throw new FoundryError('rate_limited', 'Synthetic material rate limit.', { status: 429 });
            }
        }
        return { buffer, extension: 'png' };
    });
    let state = await planMaterials(f);
    const roundId = state.rounds.at(-1).id;
    const generationSpecification = structuredClone(state.specification);
    await assert.rejects(f.service.saveSpecification(state.projectId, specification(state.revision)), { code: 'round_incomplete' });
    blockMaterials = true;
    const generation = f.service.generateRound(state.projectId, { roundId });
    try {
        await started;
        const during = await f.service.getState(state.projectId);
        assert.equal(during.rounds.at(-1).status, 'generating');
        await assert.rejects(f.service.saveSpecification(state.projectId, specification(during.revision)), { code: 'round_incomplete' });
        assert.deepEqual((await f.service.getState(state.projectId)).specification, generationSpecification);
    } finally {
        release();
        state = await generation;
    }
    assert.equal(state.rounds.at(-1).status, 'partial');
    await assert.rejects(f.service.saveSpecification(state.projectId, specification(state.revision)), { code: 'round_incomplete' });
    assert.equal(f.calls.length, 10);
    state = await f.service.generateRound(state.projectId, { roundId, retryFailed: true });
    assert.equal(state.rounds.at(-1).status, 'complete');
    const missing = path.join(f.base, state.rounds.at(-1).variants[4].imagePath);
    await rm(missing);
    await assert.rejects(f.service.saveSpecification(state.projectId, specification(state.revision)), { code: 'image_missing' });
    assert.equal((await f.service.getState(state.projectId)).revision, state.revision);
    await writeFile(missing, buffer);
    const corrected = await f.service.saveSpecification(state.projectId, specification(state.revision));
    assert.equal(corrected.specificationRevision, corrected.revision);
    assert.equal(f.calls.length, 11);
});

function childRun(code, args = []) {
    const child = spawn(process.execPath, ['--input-type=module', '--eval', code, ...args], {
        cwd: process.cwd(), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    return new Promise((resolve, reject) => {
        child.on('error', reject);
        child.on('close', (code) => resolve({ code, stdout, stderr, pid: child.pid }));
    });
}

test('separate Node processes honor revision and filesystem locks', async (t) => {
    const f = await fixture(t);
    const moduleUrl = pathToFileURL(path.resolve('.github', 'extensions', 'design-workbench', 'core.mjs')).href;
    const code = `
        import { createWorkbench } from ${JSON.stringify(moduleUrl)};
        const service = await createWorkbench({ root: process.argv[1], provider: {
            settings: ${JSON.stringify(imageSettings)}, generate: async () => { throw new Error('not called'); }
        } });
        try {
            await service.planRound('test-design', ${JSON.stringify(plan(1))});
            process.stdout.write('planned');
        } catch (error) { process.stdout.write(error.code); }
    `;
    const results = await Promise.all([childRun(code, [f.root]), childRun(code, [f.root])]);
    assert.ok(results.every((result) => result.code === 0), JSON.stringify(results));
    assert.deepEqual(results.map((result) => result.stdout).sort(), ['planned', 'revision_conflict']);
    assert.equal((await f.service.getState(f.state.projectId)).rounds.length, 1);
});

test('crashed paid reservations become unknown and dead process locks are safely recovered', async (t) => {
    const f = await fixture(t);
    let state = await f.service.planRound(f.state.projectId, plan(f.state.revision));
    const moduleUrl = pathToFileURL(path.resolve('.github', 'extensions', 'design-workbench', 'core.mjs')).href;
    const result = await childRun(`
        import { createWorkbench } from ${JSON.stringify(moduleUrl)};
        const service = await createWorkbench({ root: process.argv[1], provider: {
            settings: ${JSON.stringify(imageSettings)}, generate: async () => { process.exit(77); }
        } });
        await service.generateRound('test-design', { roundId: process.argv[2] });
    `, [f.root, state.rounds[0].id]);
    assert.equal(result.code, 77, result.stderr);
    // A crash can also leave the short state lock behind. Both owners are
    // provably dead, not merely slow or older than a guessed lease timeout.
    await writeFile(path.join(f.base, '.lock'), JSON.stringify({
        id: 'dead-owner', pid: result.pid, host: hostname(), createdAt: new Date().toISOString(),
    }));
    state = await f.service.getState(f.state.projectId);
    assert.ok(state.rounds[0].variants.some((variant) => variant.status === 'unknown'));
    await assert.rejects(f.service.generateRound(state.projectId, { roundId: state.rounds[0].id, retryFailed: true }), { code: 'unknown_acknowledgement_required' });
    state = await f.service.generateRound(state.projectId, { roundId: state.rounds[0].id, retryFailed: true, acknowledgeUnknown: true });
    assert.equal(state.rounds[0].status, 'complete');
    assert.equal(f.calls.length, 5);
});

test('ambiguous or active locks are never stolen by age', async (t) => {
    const f = await fixture(t);
    const lock = path.join(f.root, '.design-workbench', '.generation.lock');
    const state = await f.service.planRound(f.state.projectId, plan(f.state.revision));
    const owner = { id: 'alive-owner', pid: process.pid, host: hostname(), createdAt: '1990-01-01T00:00:00Z' };
    await writeFile(lock, JSON.stringify(owner));
    const unchanged = await f.service.generateRound(state.projectId, { roundId: state.rounds[0].id });
    assert.equal(unchanged.rounds[0].status, 'planned');
    assert.equal(f.calls.length, 0);
    assert.deepEqual(JSON.parse(await readFile(lock)), owner);
    await writeFile(lock, '');
    await assert.rejects(f.service.generateRound(state.projectId, { roundId: state.rounds[0].id }), { code: 'lock_recovery_required' });
});

test('transient Windows lock acquisition errors retry local persistence without repeating generation', async (t) => {
    if (process.platform !== 'win32') { t.skip('Windows-only delete-pending lock behavior.'); return; }
    let generating = false;
    const f = await fixture(t, async () => {
        generating = true;
        return { buffer, extension: 'png' };
    });
    const state = await f.service.planRound(f.state.projectId, plan(f.state.revision));
    const file = path.join(f.base, '.lock');
    const originalOpen = fsPromises.open;
    const faults = ['EPERM', 'EACCES', 'EBUSY'];
    const mock = t.mock.method(fsPromises, 'open', async (target, flags, ...options) => {
        if (target === file && flags === 'wx' && generating && faults.length) {
            const error = new Error('Injected Windows delete-pending lock contention.');
            error.code = faults.shift();
            error.syscall = 'open';
            throw error;
        }
        return originalOpen(target, flags, ...options);
    });
    syncBuiltinESMExports();
    t.after(() => { mock.mock.restore(); syncBuiltinESMExports(); });
    const complete = await f.service.generateRound(state.projectId, { roundId: state.rounds[0].id });
    assert.equal(faults.length, 0);
    assert.equal(complete.rounds[0].status, 'complete');
    assert.equal(f.calls.length, 5);
    assert.ok(complete.rounds[0].variants.every((variant) => variant.attempts.length === 1));
});

test('persistent Windows lock access denial fails explicitly without generation or unbounded retries', async (t) => {
    if (process.platform !== 'win32') { t.skip('Windows-only lock access behavior.'); return; }
    const f = await fixture(t);
    const state = await f.service.planRound(f.state.projectId, plan(f.state.revision));
    const file = path.join(f.root, '.design-workbench', '.generation.lock');
    const originalOpen = fsPromises.open;
    let attempts = 0;
    const mock = t.mock.method(fsPromises, 'open', async (target, flags, ...options) => {
        if (target === file && flags === 'wx') {
            attempts++;
            const error = new Error('Injected persistent Windows access denial.');
            error.code = 'EPERM';
            error.syscall = 'open';
            throw error;
        }
        return originalOpen(target, flags, ...options);
    });
    syncBuiltinESMExports();
    t.after(() => { mock.mock.restore(); syncBuiltinESMExports(); });
    const started = Date.now();
    await assert.rejects(f.service.generateRound(state.projectId, { roundId: state.rounds[0].id }), { code: 'lock_unavailable', status: 423 });
    assert.ok(attempts > 1);
    assert.ok(Date.now() - started < 5000);
    assert.equal(f.calls.length, 0);
    assert.equal((await f.service.getState(state.projectId)).revision, state.revision);
});

test('transient Windows atomic rename contention preserves the destination until replacement succeeds', async (t) => {
    if (process.platform !== 'win32') { t.skip('Windows-only atomic rename contention.'); return; }
    const f = await fixture(t);
    const file = path.join(f.base, 'project.json');
    const original = await readFile(file);
    const originalRename = fsPromises.rename;
    const faults = ['EPERM', 'EBUSY'];
    let attempts = 0;
    const sources = new Set();
    const mock = t.mock.method(fsPromises, 'rename', async (source, destination) => {
        if (destination === file) {
            attempts++;
            sources.add(source);
            assert.deepEqual(await readFile(file), original);
            if (faults.length) {
                const error = new Error('Injected transient Windows rename denial.');
                error.code = faults.shift();
                error.syscall = 'rename';
                throw error;
            }
        }
        return originalRename(source, destination);
    });
    syncBuiltinESMExports();
    t.after(() => { mock.mock.restore(); syncBuiltinESMExports(); });
    const state = await f.service.planRound(f.state.projectId, plan(f.state.revision));
    assert.equal(attempts, 3);
    assert.equal(sources.size, 1);
    assert.equal(state.rounds[0].status, 'planned');
    assert.equal(JSON.parse(await readFile(file)).revision, state.revision);
    assert.equal(f.calls.length, 0);
});

test('persistent Windows rename denial preserves its final error and original snapshot for recovery', async (t) => {
    if (process.platform !== 'win32') { t.skip('Windows-only atomic rename contention.'); return; }
    const f = await fixture(t);
    const file = path.join(f.base, 'project.json');
    const original = await readFile(file);
    const originalRename = fsPromises.rename;
    let attempts = 0;
    let lastError;
    const mock = t.mock.method(fsPromises, 'rename', async (source, destination) => {
        if (destination === file) {
            attempts++;
            assert.deepEqual(await readFile(file), original);
            lastError = new Error('Injected persistent Windows rename denial.');
            Object.assign(lastError, { code: 'EPERM', syscall: 'rename', path: source, dest: destination });
            throw lastError;
        }
        return originalRename(source, destination);
    });
    syncBuiltinESMExports();
    t.after(() => { mock.mock.restore(); syncBuiltinESMExports(); });
    const started = performance.now();
    await assert.rejects(f.service.planRound(f.state.projectId, plan(f.state.revision)), (error) => error === lastError);
    assert.ok(attempts > 1);
    assert.ok(performance.now() - started < 5000);
    assert.deepEqual(await readFile(file), original);
    assert.equal((await readdir(f.base)).some((name) => name.endsWith('.writing')), false);
    assert.equal(f.calls.length, 0);
    mock.mock.restore();
    syncBuiltinESMExports();
    const recovered = await f.service.getState(f.state.projectId);
    assert.equal(recovered.revision, f.state.revision + 1);
    assert.equal(recovered.rounds.length, 1);
    assert.equal(recovered.rounds[0].status, 'planned');
});

test('local panels queue fairly behind an in-progress commit without polling its filesystem lock', async (t) => {
    const f = await fixture(t);
    const other = await createWorkbench({ root: f.root, provider: f.provider });
    const file = path.join(f.base, 'project.json');
    const lockFile = path.join(f.base, '.lock');
    const originalRename = fsPromises.rename;
    const originalOpen = fsPromises.open;
    let release;
    let entered;
    const gate = new Promise((resolve) => { release = resolve; });
    const blocked = new Promise((resolve) => { entered = resolve; });
    let lockOpens = 0;
    const openMock = t.mock.method(fsPromises, 'open', async (target, flags, ...options) => {
        if (target === lockFile && flags === 'wx') lockOpens++;
        return originalOpen(target, flags, ...options);
    });
    const renameMock = t.mock.method(fsPromises, 'rename', async (source, destination) => {
        if (destination === file) { entered(); await gate; }
        return originalRename(source, destination);
    });
    syncBuiltinESMExports();
    t.after(() => { openMock.mock.restore(); renameMock.mock.restore(); syncBuiltinESMExports(); });
    const planning = f.service.planRound(f.state.projectId, plan(f.state.revision));
    await blocked;
    const reading = other.getState(f.state.projectId);
    try {
        await new Promise((resolve) => setTimeout(resolve, 75));
        assert.equal(lockOpens, 1);
    } finally {
        release();
        await Promise.allSettled([planning, reading]);
    }
    const [planned, read] = await Promise.all([planning, reading]);
    assert.equal(lockOpens, 2);
    assert.equal(read.revision, planned.revision);
    assert.deepEqual(read.rounds, planned.rounds);
});

test('each paid call sees its durable reservation and original plan settings', async (t) => {
    let f;
    f = await fixture(t, async (request) => {
        const stored = JSON.parse(await readFile(path.join(f.base, 'project.json')));
        const planned = stored.rounds[0];
        const variant = planned.variants.find((item) => item.prompt === request.prompt);
        assert.equal(variant.status, 'generating');
        assert.equal(variant.attempts.at(-1).status, 'generating');
        assert.equal(request.settings.quality, 'max');
        assert.equal(request.settings.size, '1024x1024');
        return { buffer, extension: 'png', usage: { output_tokens: 2, token: 'must-not-save' } };
    });
    const state = await f.service.planRound(f.state.projectId, plan(f.state.revision));
    f.provider.settings = { ...imageSettings, quality: 'low', size: '1536x1024' };
    const generated = await f.service.generateRound(state.projectId, { roundId: state.rounds[0].id });
    assert.equal(generated.rounds[0].status, 'complete');
    assert.equal(generated.rounds[0].variants[0].usage.token, undefined);
});

test('completed output saved just before a crash is adopted, not generated or charged twice', async (t) => {
    const f = await fixture(t);
    const state = await f.service.planRound(f.state.projectId, plan(f.state.revision));
    const round = state.rounds[0];
    const variant = round.variants[0];
    const attemptId = `attempt-${randomUUID()}`;
    const imagePath = path.join('rounds', round.id, 'images', `${variant.id}-${attemptId}.png`);
    await mkdir(path.dirname(path.join(f.base, imagePath)), { recursive: true });
    await writeFile(path.join(f.base, imagePath), buffer);
    variant.status = 'generating';
    variant.attempts.push({ id: attemptId, number: 1, status: 'generating', runId: 'missing-lease', startedAt: new Date().toISOString() });
    await writeFile(path.join(f.base, 'project.json'), JSON.stringify(state));
    const recovered = await f.service.getState(state.projectId);
    assert.equal(recovered.rounds[0].variants[0].status, 'succeeded');
    assert.equal(recovered.rounds[0].variants[0].recovered, true);
    assert.equal(recovered.rounds[0].variants[0].usage, null);
    const complete = await f.service.generateRound(state.projectId, { roundId: round.id });
    assert.equal(complete.rounds[0].status, 'complete');
    assert.equal(f.calls.length, 4);
});

test('tampered completed image cannot be used as an immutable reference or served', async (t) => {
    const f = await fixture(t);
    const state = await completeExploration(f);
    const variant = state.rounds[0].variants[0];
    const changed = Buffer.from(buffer);
    changed[changed.length - 1] ^= 1;
    await writeFile(path.join(f.base, variant.imagePath), changed);
    await assert.rejects(f.service.resolveImage(state.projectId, variant.id), { code: 'image_changed' });
    await assert.rejects(f.service.recordFeedback(state.projectId, feedback(state, { decision: 'approve-direction' })), { code: 'image_changed' });
});

test('interrupted atomic transaction rolls forward once and repairs a partial audit entry', async (t) => {
    const f = await fixture(t);
    const state = structuredClone(f.state);
    state.revision++;
    state.title = 'Recovered transaction';
    state.updatedAt = new Date().toISOString();
    const event = { id: randomUUID(), revision: state.revision, at: state.updatedAt, type: 'recovery-test' };
    await writeFile(path.join(f.base, '.transaction.json'), JSON.stringify({ state, event, artifacts: [] }));
    await writeFile(path.join(f.base, 'events.jsonl'), '{"incomplete":', { flag: 'a' });
    const recovered = await f.service.getState(state.projectId);
    assert.equal(recovered.title, state.title);
    assert.equal(recovered.revision, state.revision);
    await f.service.getState(state.projectId);
    const audit = (await readFile(path.join(f.base, 'events.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse);
    assert.equal(audit.length, 2);
    assert.equal(audit[1].id, event.id);
    assert.equal((await readdir(f.base)).includes('.transaction.json'), false);
});

test('first audit entry can recover a torn append and old transactions cannot roll state backwards', async (t) => {
    const f = await fixture(t);
    const firstEvent = JSON.parse((await readFile(path.join(f.base, 'events.jsonl'), 'utf8')).trim());
    const transaction = { state: f.state, event: firstEvent, artifacts: [] };
    await writeFile(path.join(f.base, '.transaction.json'), JSON.stringify(transaction));
    await writeFile(path.join(f.base, 'events.jsonl'), '{"torn":');
    assert.deepEqual(await f.service.getState(f.state.projectId), f.state);
    assert.equal((await readFile(path.join(f.base, 'events.jsonl'), 'utf8')).trim(), JSON.stringify(firstEvent));
    const state = await f.service.planRound(f.state.projectId, plan(f.state.revision));
    await writeFile(path.join(f.base, '.transaction.json'), JSON.stringify(transaction));
    await assert.rejects(f.service.getState(f.state.projectId), { code: 'invalid_storage' });
    assert.equal(JSON.parse(await readFile(path.join(f.base, 'project.json'))).revision, state.revision);
});

const reviewPolicy = (options = {}) => ({
    criteria: [
        { id: 'layout', passCondition: 'Required controls keep their intended relative positions.' },
        { id: 'clarity', passCondition: 'The primary action is unobstructed and readable.' },
    ], ...options,
});

async function reviewedGeneration(f, policy = reviewPolicy()) {
    const state = await f.service.planRound(f.state.projectId, plan(f.state.revision, { agentReview: policy }));
    return f.service.generateRound(state.projectId, { roundId: state.rounds[0].id });
}

function agentReports(state, failCount = 0, imageIds) {
    const round = state.rounds.at(-1);
    const selected = imageIds ?? round.variants.filter((item) => item.reviewStatus === 'awaiting-review').map((item) => item.id);
    return {
        expectedRevision: state.revision, roundId: round.id,
        reviews: selected.map((id) => {
            const image = round.variants.find((item) => item.id === id);
            return {
                imageId: id, attemptId: image.successfulAttemptId, imageHash: image.sha256,
                checker: 'mock-independent-reviewer',
                results: round.agentReview.criteria.map((criterion, index) => ({
                    checkId: criterion.id, status: index < failCount ? 'fail' : 'pass',
                    observation: index < failCount ? 'Synthetic defect in a mock test image.' : 'Synthetic passing observation.',
                    evidenceIds: ['generated-image'],
                })),
            };
        }),
    };
}

function imageRepairs(state, imageIds) {
    const round = state.rounds.at(-1);
    return {
        expectedRevision: state.revision, roundId: round.id,
        repairs: round.variants.filter((item) => imageIds ? imageIds.includes(item.id) : item.reviewStatus === 'needs-repair').map((image) => {
            const review = latestAgentReview(image);
            return {
                imageId: image.id, reviewId: review.id,
                prompt: `${image.prompt}\nCorrect observed defect in attempt ${image.attempts.length}; preserve every passing criterion.`,
                rationale: 'Address the reported defect, keeping the original composition.',
                addresses: review.results.filter((item) => item.status === 'fail').map((item) => item.checkId),
            };
        }),
    };
}

test('optional generic review needs no map or external evidence and rejects invalid policies before generation', async (t) => {
    const f = await fixture(t);
    for (const policy of [
        reviewPolicy({ criteria: [] }), reviewPolicy({ maxAttemptsPerVariant: 26 }),
        reviewPolicy({ maxAttemptsPerVariant: 0 }), reviewPolicy({ noProgressLimit: 26 }),
        reviewPolicy({ evidence: [{ id: 'source', kind: 'web', locator: 'file:///private', description: 'Invalid source' }] }),
        reviewPolicy({ criteria: [reviewPolicy().criteria[0], reviewPolicy().criteria[0]] }),
        reviewPolicy({ actor: 'human' }),
    ]) {
        await assert.rejects(f.service.planRound(f.state.projectId, plan(f.state.revision, { agentReview: policy })), { code: 'invalid_agent_review' });
    }
    assert.equal(f.calls.length, 0);
    let state = await reviewedGeneration(f);
    assert.equal(state.rounds[0].agentReview.status, 'awaiting-review');
    assert.deepEqual(state.rounds[0].agentReview.evidence, []);
    assert.equal(state.rounds[0].agentReview.maxAttemptsPerVariant, 5);
    assert.equal(state.rounds[0].agentReview.noProgressLimit, 3);
    const packet = await f.service.getAgentReviewPacket(state.projectId, { roundId: state.rounds[0].id });
    assert.equal(packet.images.length, 5);
    assert.equal(packet.images[0].imageHash, state.rounds[0].variants[0].sha256);
    assert.equal('prompt' in packet.images[0], false);
    assert.equal('agentReviews' in packet.images[0], false);
    assert.equal('ratings' in packet, false);
    await assert.rejects(f.service.recordFeedback(state.projectId, feedback(state)), { code: 'agent_review_pending' });
    const pendingDraft = feedback(state);
    delete pendingDraft.actor;
    delete pendingDraft.decision;
    await assert.rejects(f.service.saveFeedbackDraft(state.projectId, pendingDraft), { code: 'agent_review_pending' });
    state = await f.service.recordAgentReview(state.projectId, agentReports(state));
    assert.equal(state.rounds[0].agentReview.status, 'passed');
    assert.equal(state.feedback.length, 0);
    assert.deepEqual(state.approvedDirectionIds, []);
    assert(state.rounds[0].variants.every((item) => item.agentReviews[0].actor === 'agent-review'));
    state = await f.service.recordFeedback(state.projectId, feedback(state));
    assert.equal(state.feedback[0].actor, 'human');
});

test('agent findings bind exact attempts and hashes, require full checks, and optionally cite other evidence', async (t) => {
    const f = await fixture(t);
    let state = await reviewedGeneration(f, reviewPolicy({
        evidence: [{ id: 'manual', kind: 'document', locator: 'fixture-manual.txt', description: 'Mock local requirements.' }],
    }));
    const id = state.rounds[0].variants[0].id;
    for (const patch of [
        { attemptId: 'attempt-other' }, { imageHash: '0'.repeat(64) },
        { actor: 'human' }, { score: 10 }, { results: [] },
    ]) {
        const input = agentReports(state, 0, [id]);
        Object.assign(input.reviews[0], patch);
        await assert.rejects(f.service.recordAgentReview(state.projectId, input));
    }
    const unknownEvidence = agentReports(state, 0, [id]);
    unknownEvidence.reviews[0].results[0].evidenceIds = ['not-inspected'];
    await assert.rejects(f.service.recordAgentReview(state.projectId, unknownEvidence), { code: 'invalid_agent_review' });
    const valid = agentReports(state, 0, [id]);
    valid.reviews[0].evidence = [{ id: 'public-doc', kind: 'web', locator: 'https://example.org/design', description: 'Synthetic citation; no live retrieval in this test.' }];
    valid.reviews[0].results[0].evidenceIds = ['generated-image', 'manual', 'public-doc'];
    state = await f.service.recordAgentReview(state.projectId, valid);
    const record = state.rounds[0].variants[0].agentReviews[0];
    assert.equal(record.evidence[0].kind, 'web');
    await assert.rejects(f.service.recordAgentReview(state.projectId, { ...valid, expectedRevision: state.revision }), { code: 'review_exists' });
    await assert.rejects(f.service.recordAgentReview(state.projectId, valid), { code: 'revision_conflict' });
    assert.equal(f.calls.length, 5);
});

test('only failed variants regenerate; all originals, prompt provenance, settings and unchanged passes survive', async (t) => {
    const f = await fixture(t);
    let state = await reviewedGeneration(f);
    const roundId = state.rounds[0].id;
    const first = structuredClone(state.rounds[0].variants[0]);
    const reports = agentReports(state);
    reports.reviews[0].results[0].status = 'fail';
    state = await f.service.recordAgentReview(state.projectId, reports);
    const preserved = structuredClone(state.rounds[0].variants.slice(1));
    const originalPlan = await readFile(path.join(f.base, 'rounds', roundId, 'plan.json'));
    const passedRepair = imageRepairs(state, [preserved[0].id]);
    await assert.rejects(f.service.prepareImageRepairs(state.projectId, passedRepair), { code: 'repair_not_allowed' });
    state = await f.service.prepareImageRepairs(state.projectId, imageRepairs(state));
    assert.equal(f.calls.length, 5);
    assert.equal(state.rounds[0].variants[0].reviewStatus, 'awaiting-generation');
    assert.deepEqual(state.rounds[0].variants[0].referenceIds, first.referenceIds);
    assert.equal(await f.service.resolveAttempt(state.projectId, first.id, first.successfulAttemptId), path.join(f.base, first.imagePath));
    const resumed = await createWorkbench({ root: f.root, provider: f.provider });
    state = await resumed.generateRound(state.projectId, { roundId });
    assert.equal(f.calls.length, 6);
    const replacement = state.rounds[0].variants[0];
    assert.notEqual(replacement.successfulAttemptId, first.successfulAttemptId);
    assert.equal(replacement.reviewStatus, 'awaiting-review');
    assert.equal(replacement.attempts[1].prompt, f.calls[5].prompt);
    assert.equal(replacement.attempts[1].repair.fromAttemptId, first.successfulAttemptId);
    assert.deepEqual(f.calls[5].settings, state.rounds[0].settings);
    assert.deepEqual(state.rounds[0].variants.slice(1), preserved);
    assert.deepEqual(await readFile(path.join(f.base, 'rounds', roundId, 'plan.json')), originalPlan);
    const packet = await resumed.getAgentReviewPacket(state.projectId, { roundId });
    assert.equal(packet.images.length, 1);
    const stale = agentReports(state, 0, [first.id]);
    stale.reviews[0].attemptId = first.successfulAttemptId;
    await assert.rejects(resumed.recordAgentReview(state.projectId, stale), { code: 'review_image_conflict' });
    state = await resumed.recordAgentReview(state.projectId, agentReports(state));
    assert.equal(state.rounds[0].agentReview.status, 'passed');
    assert.equal(state.rounds[0].variants[0].agentReviews.length, 2);
    assert.deepEqual(await readFile(path.join(f.base, first.imagePath)), buffer);
});

test('five-attempt ceiling includes the first batch and permits at most 25 paid calls, even across resume', async (t) => {
    const f = await fixture(t);
    let state = await reviewedGeneration(f, reviewPolicy({
        criteria: Array.from({ length: 5 }, (_, index) => ({ id: `check-${index}`, passCondition: `Mock mandatory condition ${index}.` })),
    }));
    for (let attempt = 1; attempt <= 5; attempt++) {
        state = await f.service.recordAgentReview(state.projectId, agentReports(state, 6 - attempt));
        if (attempt < 5) {
            state = await f.service.prepareImageRepairs(state.projectId, imageRepairs(state));
            state = await f.service.generateRound(state.projectId, { roundId: state.rounds[0].id });
        }
    }
    assert.equal(f.calls.length, 25);
    assert.equal(state.rounds[0].agentReview.status, 'capped');
    assert(state.rounds[0].variants.every((item) => item.attempts.length === 5 && item.reviewReason === 'attempt-limit'));
    const resumed = await createWorkbench({ root: f.root, provider: f.provider });
    await assert.rejects(resumed.prepareImageRepairs(state.projectId, imageRepairs(state, [state.rounds[0].variants[0].id])), { code: 'repair_not_allowed' });
    await assert.rejects(resumed.configureAgentReview(state.projectId, {
        expectedRevision: state.revision, roundId: state.rounds[0].id, policy: reviewPolicy(),
    }), { code: 'review_already_configured' });
    await resumed.generateRound(state.projectId, { roundId: state.rounds[0].id, retryFailed: true, acknowledgeUnknown: true });
    assert.equal(f.calls.length, 25);
    assert.equal((await resumed.getState(state.projectId)).rounds[0].agentReview.status, 'capped');
    assert.equal(state.feedback.length, 0);
});

test('repeated defects and swaps of passing checks do not count as progress', async (t) => {
    const f = await fixture(t);
    let state = await reviewedGeneration(f, reviewPolicy({ noProgressLimit: 2 }));
    const id = state.rounds[0].variants[0].id;
    const reports = agentReports(state);
    reports.reviews[0].results[0].status = 'fail';
    state = await f.service.recordAgentReview(state.projectId, reports);
    for (let repair = 1; repair <= 2; repair++) {
        state = await f.service.prepareImageRepairs(state.projectId, imageRepairs(state));
        state = await f.service.generateRound(state.projectId, { roundId: state.rounds[0].id });
        const input = agentReports(state, 0, [id]);
        input.reviews[0].results[repair % 2].status = 'fail';
        state = await f.service.recordAgentReview(state.projectId, input);
    }
    assert.equal(f.calls.length, 7);
    assert.equal(state.rounds[0].agentReview.status, 'capped');
    assert.equal(state.rounds[0].variants[0].reviewReason, 'no-progress-limit');
    assert.equal(state.rounds[0].variants[0].noProgress, 2);
});

test('authorized budget amendments reopen best-reviewed caps without resetting history or weakening criteria', async (t) => {
    const f = await fixture(t);
    let state = await reviewedGeneration(f, reviewPolicy({ maxAttemptsPerVariant: 2 }));
    const roundId = state.rounds[0].id;
    const imageId = state.rounds[0].variants[0].id;
    const initial = agentReports(state);
    initial.reviews[0].results[0].status = 'fail';
    state = await f.service.recordAgentReview(state.projectId, initial);
    state = await f.service.prepareImageRepairs(state.projectId, imageRepairs(state));
    state = await f.service.generateRound(state.projectId, { roundId });
    state = await f.service.recordAgentReview(state.projectId, agentReports(state, 2, [imageId]));
    const original = structuredClone(state.rounds[0]);
    const savedPlan = await readFile(path.join(f.base, 'rounds', roundId, 'plan.json'));
    const amendment = { expectedRevision: state.revision, roundId, maxAttemptsPerVariant: 25,
        noProgressLimit: 4, authorization: 'User explicitly raised total attempts to 25 and stagnation tolerance to four.' };
    await assert.rejects(f.service.amendAgentReviewBudget(state.projectId, { ...amendment, authorization: '' }), { code: 'invalid_input' });
    await assert.rejects(f.service.amendAgentReviewBudget(state.projectId, { ...amendment, maxAttemptsPerVariant: 1 }), { code: 'invalid_budget_amendment' });
    state = await f.service.amendAgentReviewBudget(state.projectId, amendment);
    const round = state.rounds[0];
    assert.equal(round.agentReview.status, 'needs-repair');
    assert.equal(round.variants[0].reviewStatus, 'needs-repair');
    assert.equal(round.variants[0].presentation, undefined);
    assert.equal(round.variants[0].noProgress, 1);
    assert.equal(round.variants[0].attempts.length, 2);
    assert.equal(round.variants[0].successfulAttemptId, original.variants[0].successfulAttemptId);
    assert.deepEqual(round.variants[0].attempts, original.variants[0].attempts);
    assert.deepEqual(round.variants[0].agentReviews, original.variants[0].agentReviews);
    assert.deepEqual(round.variants.slice(1), original.variants.slice(1));
    assert.deepEqual(round.agentReview.criteria, original.agentReview.criteria);
    assert.notEqual(round.agentReview.policyHash, original.agentReview.policyHash);
    assert.equal(round.agentReview.budgetAmendments[0].previousPolicyHash, original.agentReview.policyHash);
    assert.equal(round.agentReview.budgetAmendments[0].counters[0].attemptsUsed, 2);
    assert.deepEqual(await readFile(path.join(f.base, 'rounds', roundId, 'plan.json')), savedPlan);
    const resumed = await createWorkbench({ root: f.root, provider: f.provider });
    assert.deepEqual(await resumed.getState(state.projectId), state);
    assert.equal(f.calls.length, 6);
    assert.equal(state.feedback.length, 0);
    await assert.rejects(resumed.amendAgentReviewBudget(state.projectId, amendment), { code: 'revision_conflict' });
    for (let noProgress = 2; noProgress <= 4; noProgress++) {
        state = await resumed.prepareImageRepairs(state.projectId, imageRepairs(state));
        state = await resumed.generateRound(state.projectId, { roundId });
        state = await resumed.recordAgentReview(state.projectId, agentReports(state, 2, [imageId]));
        assert.equal(state.rounds[0].variants[0].noProgress, noProgress);
    }
    assert.equal(state.rounds[0].variants[0].attempts.length, 5);
    assert.equal(state.rounds[0].variants[0].reviewReason, 'no-progress-limit');
    assert.equal(state.rounds[0].variants[0].presentation.selection, 'best-reviewed');
});

test('25 total attempts are a per-scenario ceiling, not 25 additional attempts', async (t) => {
    const f = await fixture(t);
    const policy = reviewPolicy({ maxAttemptsPerVariant: 25, noProgressLimit: 4,
        criteria: Array.from({ length: 25 }, (_, index) => ({ id: `check-${index}`, passCondition: `Mock requirement ${index}.` })) });
    let state = await reviewedGeneration(f, policy);
    const roundId = state.rounds[0].id;
    const imageId = state.rounds[0].variants[0].id;
    const initial = agentReports(state);
    initial.reviews[0] = agentReports(state, 25, [imageId]).reviews[0];
    state = await f.service.recordAgentReview(state.projectId, initial);
    for (let attempt = 2; attempt <= 25; attempt++) {
        state = await f.service.prepareImageRepairs(state.projectId, imageRepairs(state));
        state = await f.service.generateRound(state.projectId, { roundId });
        state = await f.service.recordAgentReview(state.projectId, agentReports(state, 26 - attempt, [imageId]));
    }
    assert.equal(state.rounds[0].variants[0].attempts.length, 25);
    assert.equal(state.rounds[0].variants[0].reviewReason, 'attempt-limit');
    assert(state.rounds[0].variants.slice(1).every((variant) => variant.attempts.length === 1));
    assert.equal(f.calls.length, 29);
    await assert.rejects(f.service.prepareImageRepairs(state.projectId, imageRepairs(state, [imageId])), { code: 'repair_not_allowed' });
});

test('budget amendments reject human drafts, submitted feedback, cancelled reviews and unknown outcomes', async (t) => {
    for (const gate of ['draft', 'feedback', 'cancelled', 'unknown']) {
        const f = await fixture(t, gate === 'unknown' ? (_request, call) => {
            if (call === 6) throw new FoundryError('transport', 'Unknown paid outcome.', { unknownOutcome: true });
            return { buffer, extension: 'png' };
        } : undefined);
        let state = await reviewedGeneration(f, reviewPolicy({ maxAttemptsPerVariant: 2 }));
        const roundId = state.rounds[0].id;
        const initial = agentReports(state);
        initial.reviews[0].results[0].status = 'fail';
        state = await f.service.recordAgentReview(state.projectId, initial);
        if (gate === 'cancelled') state = await f.service.stopAgentReview(state.projectId, { expectedRevision: state.revision, roundId, reason: 'User stopped.' });
        else {
            state = await f.service.prepareImageRepairs(state.projectId, imageRepairs(state, [state.rounds[0].variants[0].id]));
            state = await f.service.generateRound(state.projectId, { roundId });
            if (gate !== 'unknown') {
                state = await f.service.recordAgentReview(state.projectId, agentReports(state));
                if (gate === 'draft') state = await f.service.saveFeedbackDraft(state.projectId, {
                    expectedRevision: state.revision, roundId, ratings: [], overall: 'Human editing.' });
                else state = await f.service.recordFeedback(state.projectId, feedback(state));
            }
        }
        await assert.rejects(f.service.amendAgentReviewBudget(state.projectId, {
            expectedRevision: state.revision, roundId, maxAttemptsPerVariant: 25, noProgressLimit: 4,
            authorization: 'User-directed extension.',
        }), { code: gate === 'feedback' ? 'round_not_current' : gate === 'cancelled' ? 'review_not_active' : 'review_busy' });
    }
});

test('a fifteen-screen campaign advances three batches without invented ratings or scenario budget resets', async (t) => {
    const f = await fixture(t);
    let state = await completeExploration(f);
    state = await f.service.recordFeedback(state.projectId, feedback(state, { decision: 'approve-direction' }));
    state = await f.service.saveSpecification(state.projectId, { ...specification(state.revision),
        scenarios: Array.from({ length: 15 }, (_, index) => ({ id: `scenario-${index + 1}`, requiredContent: 'A distinct business decision.' })) });
    const policy = reviewPolicy({ maxAttemptsPerVariant: 1, noProgressLimit: 4 });
    state = await f.service.planRound(state.projectId, plan(state.revision, { kind: 'materials', agentReview: policy }));
    state = await f.service.generateRound(state.projectId, { roundId: state.rounds.at(-1).id });
    state = await f.service.recordAgentReview(state.projectId, agentReports(state, 1));
    const existing = structuredClone(state.rounds.at(-1).variants);
    const input = { expectedRevision: state.revision, title: 'Fifteen business screens',
        authorization: 'User explicitly requested fifteen screens and per-screen critics without fifteen ratings.',
        maxAttemptsPerVariant: 1, noProgressLimit: 4,
        scenarios: Array.from({ length: 15 }, (_, index) => ({ scenarioId: `scenario-${index + 1}`, title: `Screen ${index + 1}`,
            purpose: 'Support a named business decision.', composition: index === 6 ? 'Focused 2D workspace.' : 'Contextual controls.',
            executiveDecisions: 'CFO cost; CIO governed workflow; CTO trustworthy calculation; CEO value.',
            ...(index < 5 ? { imageId: existing[index].id } : {}) })) };
    state = await f.service.authorizeMaterialCampaign(state.projectId, input);
    const campaignId = state.materialCampaign.id;
    assert.equal(state.materialCampaign.scenarios.length, 15);
    assert.equal(state.feedback.length, 1);
    assert.deepEqual(state.approvedMaterialIds, []);
    assert.deepEqual(state.rounds.at(-1).variants[0].attempts, existing[0].attempts);
    await assert.rejects(f.service.authorizeMaterialCampaign(state.projectId, { ...input, expectedRevision: state.revision }), { code: 'campaign_exists' });
    for (let batch = 1; batch < 3; batch++) {
        const next = plan(state.revision, { kind: 'materials', campaignId, agentReview: policy });
        next.variants.forEach((variant, index) => { variant.scenarioId = `scenario-${batch * 5 + index + 1}`; });
        await assert.rejects(f.service.planRound(state.projectId, { ...next, agentReview: reviewPolicy() }), { code: 'campaign_budget_conflict' });
        await assert.rejects(f.service.planRound(state.projectId, { ...next,
            variants: next.variants.map((variant) => ({ ...variant, scenarioId: 'scenario-1' })) }), { code: 'scenario_conflict' });
        state = await f.service.planRound(state.projectId, next);
        await assert.rejects(f.service.planRound(state.projectId, { ...next, expectedRevision: state.revision }), { code: 'feedback_required' });
        state = await f.service.generateRound(state.projectId, { roundId: state.rounds.at(-1).id });
        state = await f.service.recordAgentReview(state.projectId, agentReports(state, 1));
    }
    const materials = state.rounds.filter((round) => round.campaignId === campaignId).flatMap((round) => round.variants);
    assert.equal(materials.length, 15);
    assert.equal(new Set(materials.map((variant) => variant.scenarioId)).size, 15);
    assert(materials.every((variant) => variant.attempts.length === 1 && variant.presentation.selection === 'best-reviewed'));
    assert.equal(state.feedback.length, 1);
    assert.deepEqual(state.approvedMaterialIds, []);
    assert.equal(state.phase, 'materials');
    const resumed = await createWorkbench({ root: f.root, provider: f.provider });
    assert.deepEqual(await resumed.getState(state.projectId), state);
    const before = structuredClone(state);
    state = await resumed.approveMaterialCampaign(state.projectId, campaignApproval(state));
    assert.equal(state.phase, 'handoff');
    assert.equal(state.approvedMaterialIds.length, 15);
    assert.deepEqual(state.rounds, before.rounds);
    assert.deepEqual(state.feedback.at(-1).ratings, []);
    assert.equal(state.feedback.at(-1).reviewedImages.length, 15);
    assert.equal(state.feedback.at(-1).source, 'local-browser');
    assert.equal(state.feedback.at(-1).approvedSpecificationRevision, before.specificationRevision);
});

async function campaignForExtension(t, { reviewed = true, scenarioCount = 5, maxAttemptsPerVariant = 1 } = {}) {
    const f = await fixture(t);
    let state = await completeExploration(f);
    state = await f.service.recordFeedback(state.projectId, feedback(state, { decision: 'approve-direction' }));
    state = await f.service.saveSpecification(state.projectId, { ...specification(state.revision),
        scenarios: Array.from({ length: scenarioCount }, (_, index) => ({ id: `scenario-${index + 1}`, steps: ['Inspect'] })) });
    state = await f.service.planRound(state.projectId, plan(state.revision, {
        kind: 'materials', agentReview: reviewPolicy({ maxAttemptsPerVariant, noProgressLimit: 4 }),
    }));
    state = await f.service.generateRound(state.projectId, { roundId: state.rounds.at(-1).id });
    const ids = state.rounds.at(-1).variants.map((variant) => variant.id);
    state = await f.service.authorizeMaterialCampaign(state.projectId, {
        expectedRevision: state.revision, title: 'Original coverage', authorization: 'User requested initial coverage.',
        maxAttemptsPerVariant, noProgressLimit: 4,
        scenarios: Array.from({ length: scenarioCount }, (_, index) => ({ scenarioId: `scenario-${index + 1}`,
            title: `Screen ${index + 1}`, purpose: 'Original decision.', composition: 'Contextual workspace.',
            executiveDecisions: 'Governed outcome.', ...(index < 5 ? { imageId: ids[index] } : {}) })),
    });
    if (reviewed) {
        const reports = agentReports(state);
        reports.reviews[0].results[0].status = 'fail';
        state = await f.service.recordAgentReview(state.projectId, reports);
    }
    return { ...f, state };
}

function campaignApproval(state) {
    const variants = state.rounds.filter((round) => round.campaignId === state.materialCampaign.id).flatMap((round) => round.variants);
    return {
        expectedRevision: state.revision, campaignId: state.materialCampaign.id,
        actor: 'human', source: 'local-browser', materialsConfirmed: true,
        reviewedImages: state.materialCampaign.scenarios.map((scenario) => {
            const variant = variants.find((image) => image.scenarioId === scenario.scenarioId);
            return { scenarioId: scenario.scenarioId, imageId: variant?.id,
                attemptId: variant?.successfulAttemptId, imageHash: variant?.sha256 };
        }),
    };
}

test('campaign reference approval rejects stale, partial, changed and impersonated confirmations without mutation', async (t) => {
    const f = await campaignForExtension(t);
    const input = campaignApproval(f.state);
    for (const [changes, code] of [
        [{ expectedRevision: f.state.revision - 1 }, 'revision_conflict'],
        [{ campaignId: 'campaign-foreign' }, 'campaign_conflict'],
        [{ actor: 'ai-test' }, 'invalid_actor'],
        [{ source: 'cli' }, 'invalid_actor'],
        [{ materialsConfirmed: false }, 'invalid_actor'],
        [{ reviewedImages: input.reviewedImages.slice(1) }, 'image_changed'],
        [{ reviewedImages: input.reviewedImages.map((image) => ({ ...image, imageHash: '0'.repeat(64) })) }, 'image_changed'],
    ]) {
        await assert.rejects(f.service.approveMaterialCampaign(f.state.projectId, { ...input, ...changes }), { code });
        assert.deepEqual(await f.service.getState(f.state.projectId), f.state);
    }
    const approved = await f.service.approveMaterialCampaign(f.state.projectId, input);
    assert.deepEqual(approved.feedback.at(-1).ratings, []);
    assert.equal(approved.approvedMaterialIds.length, 5);
    await assert.rejects(f.service.approveMaterialCampaign(f.state.projectId, {
        ...input, expectedRevision: approved.revision,
    }), { code: 'campaign_conflict' });
});

test('campaign reference approval requires complete coverage and preserves existing feedback drafts', async (t) => {
    const partial = await campaignForExtension(t, { scenarioCount: 10 });
    await assert.rejects(partial.service.approveMaterialCampaign(partial.state.projectId, campaignApproval(partial.state)), { code: 'scenario_conflict' });
    const pending = await campaignForExtension(t, { reviewed: false });
    await assert.rejects(pending.service.approveMaterialCampaign(pending.state.projectId, campaignApproval(pending.state)), { code: 'agent_review_pending' });
    const f = await campaignForExtension(t);
    const state = await f.service.saveFeedbackDraft(f.state.projectId, {
        expectedRevision: f.state.revision, roundId: f.state.rounds.at(-1).id,
        ratings: [], overall: 'Human comments must not be discarded.',
    });
    await assert.rejects(f.service.approveMaterialCampaign(state.projectId, campaignApproval(state)), { code: 'review_busy' });
    assert.deepEqual(await f.service.getState(state.projectId), state);
    const tampered = await campaignForExtension(t);
    await writeFile(path.join(tampered.base, tampered.state.rounds.at(-1).variants[0].imagePath), buffer.subarray(0, 10));
    await assert.rejects(tampered.service.approveMaterialCampaign(tampered.state.projectId, campaignApproval(tampered.state)));
    assert.deepEqual((await tampered.service.getState(tampered.state.projectId)).approvedMaterialIds, []);
});

function campaignExtension(state) {
    return { expectedRevision: state.revision, campaignId: state.materialCampaign.id,
        title: 'Original coverage plus presentation', authorization: 'User explicitly requested five live presentation views.',
        maxAttemptsPerVariant: 1, noProgressLimit: 4,
        scenarios: Array.from({ length: 5 }, (_, index) => ({ scenarioId: `presentation-${index + 1}`,
            title: `Presentation ${index + 1}`, purpose: 'Shared executive narrative.', composition: 'Large title and live UI.',
            executiveDecisions: 'CEO decision, CFO economics and CTO trust.',
            canonicalScenario: { id: `presentation-${index + 1}`, steps: ['Focus', 'Inspect', 'Exit'], mapRequired: false } })) };
}

function materialRevision(state) {
    const round = state.rounds.at(-1);
    return { expectedRevision: state.revision, roundId: round.id, campaignId: state.materialCampaign.id,
        authorization: 'User requested focused presentation instead of operational chrome.',
        rationale: 'Relevant illustrations remain, unrelated chrome is hidden.',
        styleGuideAddendum: 'Presentation-only focus; ordinary workspaces stay unchanged.',
        criteria: [...round.agentReview.criteria, { id: 'relevance', passCondition: 'Only claim-relevant illustrations are visible.' }],
        variants: round.variants.map((variant) => ({ imageId: variant.id, prompt: `Focused illustration for ${variant.scenarioId}`,
            composition: 'Dominant headline, relevant illustration and minimal presenter controls.',
            canonicalScenario: { ...state.specification.scenarios.find((item) => item.id === variant.scenarioId),
                presentationFocus: 'Hide unrelated operational chrome.' } })),
    };
}

async function terminalRevisionFixture(t) {
    const f = await campaignForExtension(t, { maxAttemptsPerVariant: 25 });
    let state = f.state;
    const firstId = state.rounds.at(-1).variants[0].id;
    for (let index = 0; index < 4; index++) {
        state = await f.service.prepareImageRepairs(state.projectId, imageRepairs(state, [firstId]));
        state = await f.service.generateRound(state.projectId, { roundId: state.rounds.at(-1).id });
        state = await f.service.recordAgentReview(state.projectId, agentReports(state, 1, [firstId]));
    }
    assert.equal(state.rounds.at(-1).variants[0].reviewStatus, 'capped');
    return { ...f, state };
}

test('user-directed material revision preserves provenance and stagnation across a new baseline and reopen', async (t) => {
    const f = await terminalRevisionFixture(t);
    const before = structuredClone(f.state);
    const original = before.rounds.at(-1);
    let state = await f.service.reviseMaterialRound(before.projectId, materialRevision(before));
    let round = state.rounds.at(-1);
    assert.deepEqual(state.rounds.slice(0, -1), before.rounds.slice(0, -1));
    assert.deepEqual(round.specificationSnapshot, original.specificationSnapshot);
    assert.equal(round.specificationRevision, original.specificationRevision);
    assert.equal(round.activeSpecificationRevision, state.specificationRevision);
    assert.deepEqual(round.designRevisions[0].previousPolicy, original.agentReview);
    for (let index = 0; index < 5; index++) {
        assert.equal(round.variants[index].id, original.variants[index].id);
        assert.deepEqual(round.variants[index].attempts, original.variants[index].attempts);
        assert.deepEqual(round.variants[index].agentReviews, original.variants[index].agentReviews);
        assert.equal(round.variants[index].noProgress, original.variants[index].noProgress);
        assert.equal(bestReviewedAttempt(round.variants[index]), null);
    }
    assert.deepEqual(state.approvedMaterialIds, []);
    const resumed = await createWorkbench({ root: f.root, provider: f.provider, settings: imageSettings });
    assert.deepEqual(await resumed.getState(state.projectId), state);
    state = await resumed.generateRound(state.projectId, { roundId: round.id });
    const packet = await resumed.getAgentReviewPacket(state.projectId, { roundId: round.id });
    assert.deepEqual(packet.specification, state.specification);
    state = await resumed.recordAgentReview(state.projectId, agentReports(state, 1));
    round = state.rounds.at(-1);
    assert.equal(round.variants[0].reviewStatus, 'capped');
    assert.equal(round.variants[0].noProgress, 4);
    for (let index = 0; index < 5; index++) {
        const variant = round.variants[index];
        assert.equal(variant.attempts.length, original.variants[index].attempts.length + 1);
        assert.equal(variant.attempts.at(-1).kind, 'user-revision');
        assert.equal(variant.agentReviews.at(-1).improved, null);
        assert.equal(variant.agentReviews.at(-1).baselineUserRevision, true);
        assert.equal(bestReviewedAttempt(variant).attempt.id, variant.attempts.at(-1).id);
    }
    await assert.rejects(resumed.prepareImageRepairs(state.projectId, imageRepairs(state, [round.variants[0].id])),
        { code: 'repair_not_allowed' });
    assert.deepEqual(await resumed.getState(state.projectId), state);
});

test('user-directed material revision rejects stale, duplicate, unchanged and budget-changing requests without mutation', async (t) => {
    const f = await terminalRevisionFixture(t);
    const input = materialRevision(f.state);
    for (const [mutate, code] of [
        [(value) => value.expectedRevision--, 'revision_conflict'],
        [(value) => value.variants.pop(), 'invalid_variants'],
        [(value) => { value.variants[1].imageId = value.variants[0].imageId; }, 'invalid_variants'],
        [(value) => { value.variants[0].imageId = 'image-unknown'; }, 'scenario_conflict'],
        [(value) => { value.variants[0].canonicalScenario = f.state.specification.scenarios[0]; }, 'scenario_conflict'],
        [(value) => { value.authorization = ''; }, 'invalid_input'],
        [(value) => { value.maxAttemptsPerVariant = 25; }, 'campaign_budget_conflict'],
        [(value) => { value.noProgressLimit = 5; }, 'campaign_budget_conflict'],
    ]) {
        const invalid = structuredClone(input);
        mutate(invalid);
        await assert.rejects(f.service.reviseMaterialRound(f.state.projectId, invalid), { code });
        assert.deepEqual(await f.service.getState(f.state.projectId), f.state);
    }
    const exhausted = await campaignForExtension(t);
    await assert.rejects(exhausted.service.reviseMaterialRound(exhausted.state.projectId, materialRevision(exhausted.state)),
        { code: 'review_capped' });
});

test('coverage extension versions new scenarios without changing old images, criteria, caps or snapshots', async (t) => {
    const f = await campaignForExtension(t);
    const before = structuredClone(f.state);
    const originalSpecification = await readFile(path.join(f.base, 'specifications', `revision-${before.specificationRevision}.json`));
    const originalAuthorization = await readFile(path.join(f.base, 'campaigns', before.materialCampaign.id, 'authorization.json'));
    let state = await f.service.extendMaterialCampaign(before.projectId, campaignExtension(before));
    assert.equal(f.calls.length, 10);
    assert.equal(state.materialCampaign.id, before.materialCampaign.id);
    assert.equal(state.materialCampaign.specificationRevision, before.materialCampaign.specificationRevision);
    assert.deepEqual(state.materialCampaign.scenarios.slice(0, 5), before.materialCampaign.scenarios);
    assert.deepEqual(state.rounds, before.rounds);
    assert.deepEqual(state.specification.scenarios.slice(0, 5), before.specification.scenarios);
    for (const key of ['styleGuide', 'scene', 'acceptance']) assert.deepEqual(state.specification[key], before.specification[key]);
    assert.equal(state.specification.scenarios.length, 10);
    assert.equal(state.materialCampaign.scenarios.length, 10);
    assert.deepEqual(state.materialCampaign.scenarios.slice(5).map((entry) => entry.number), [6, 7, 8, 9, 10]);
    assert.equal(state.specificationRevision, before.revision + 1);
    assert.deepEqual(state.feedback, before.feedback);
    assert.deepEqual(state.approvedMaterialIds, []);
    assert.deepEqual(await readFile(path.join(f.base, 'specifications', `revision-${before.specificationRevision}.json`)), originalSpecification);
    assert.deepEqual(await readFile(path.join(f.base, 'campaigns', before.materialCampaign.id, 'authorization.json')), originalAuthorization);
    const amendment = state.materialCampaign.scopeAmendments[0];
    assert.equal(amendment.previousScenarioCount, 5);
    assert.equal(amendment.preservedImages[0].reviewStatus, 'capped');
    assert.deepEqual(JSON.parse(await readFile(path.join(f.base, 'campaigns', before.materialCampaign.id,
        'scope-amendments', `${amendment.id}.json`))), amendment);
    await assert.rejects(f.service.extendMaterialCampaign(state.projectId, campaignExtension(state)), { code: 'campaign_incomplete' });
    const next = plan(state.revision, { kind: 'materials', campaignId: before.materialCampaign.id,
        agentReview: reviewPolicy({ maxAttemptsPerVariant: 1, noProgressLimit: 4 }) });
    next.variants.forEach((variant, index) => { variant.scenarioId = `presentation-${index + 1}`; });
    state = await f.service.planRound(state.projectId, next);
    assert.equal(state.rounds.at(-1).specificationRevision, before.revision + 1);
    assert.equal(state.rounds.at(-1).specificationSnapshot.scenarios.length, 10);
    assert.deepEqual(state.rounds.slice(0, -1), before.rounds);
    const resumed = await createWorkbench({ root: f.root, provider: f.provider });
    assert.deepEqual(await resumed.getState(state.projectId), state);
});

test('coverage extensions reject rebinding, invalid batches, changed limits and stale revisions without mutation', async (t) => {
    const f = await campaignForExtension(t);
    const input = campaignExtension(f.state);
    const duplicate = structuredClone(input);
    duplicate.scenarios[1] = duplicate.scenarios[0];
    const oldId = structuredClone(input);
    oldId.scenarios[0].scenarioId = 'scenario-1';
    oldId.scenarios[0].canonicalScenario.id = 'scenario-1';
    const mismatch = structuredClone(input);
    mismatch.scenarios[0].canonicalScenario.id = 'different-id';
    const rebound = structuredClone(input);
    rebound.scenarios[0].imageId = f.state.rounds.at(-1).variants[0].id;
    for (const [invalid, code] of [
        [duplicate, 'scenario_conflict'], [oldId, 'scenario_conflict'], [mismatch, 'scenario_conflict'], [rebound, 'scenario_conflict'],
        [{ ...input, scenarios: input.scenarios.slice(1) }, 'invalid_scenarios'],
        [{ ...input, scenarios: Array.from({ length: 100 }, () => input.scenarios[0]) }, 'invalid_scenarios'],
        [{ ...input, maxAttemptsPerVariant: 2 }, 'campaign_budget_conflict'],
        [{ ...input, noProgressLimit: 5 }, 'campaign_budget_conflict'],
        [{ ...input, expectedRevision: f.state.revision - 1 }, 'revision_conflict'],
        [{ ...input, campaignId: 'different-campaign' }, 'campaign_conflict'],
    ]) {
        await assert.rejects(f.service.extendMaterialCampaign(f.state.projectId, invalid), { code });
        assert.deepEqual(await f.service.getState(f.state.projectId), f.state);
    }
});

test('coverage extensions respect incomplete reviews, missing coverage, human drafts, feedback and cancellation', async (t) => {
    for (const gate of ['review', 'coverage', 'draft', 'feedback', 'cancelled']) {
        const f = await campaignForExtension(t, { reviewed: !['review', 'cancelled'].includes(gate),
            scenarioCount: gate === 'coverage' ? 10 : 5 });
        let state = f.state;
        const roundId = state.rounds.at(-1).id;
        if (gate === 'draft') state = await f.service.saveFeedbackDraft(state.projectId, {
            expectedRevision: state.revision, roundId, ratings: [], overall: 'Human editing.' });
        if (gate === 'feedback') state = await f.service.recordFeedback(state.projectId, feedback(state));
        if (gate === 'cancelled') state = await f.service.stopAgentReview(state.projectId, {
            expectedRevision: state.revision, roundId, reason: 'User cancelled.' });
        await assert.rejects(f.service.extendMaterialCampaign(state.projectId, campaignExtension(state)),
            { code: gate === 'feedback' ? 'round_not_current' : 'campaign_incomplete' });
        assert.equal(f.calls.length, 10);
    }
});

test('one expanded campaign reassessment preserves history and counters, and stale passes cannot win presentation', async (t) => {
    const f = await fixture(t);
    let state = await completeExploration(f);
    state = await f.service.recordFeedback(state.projectId, feedback(state, { decision: 'approve-direction' }));
    state = await f.service.saveSpecification(state.projectId, { ...specification(state.revision),
        scenarios: Array.from({ length: 5 }, (_, index) => ({ id: `scenario-${index + 1}` })) });
    state = await f.service.planRound(state.projectId, plan(state.revision, {
        kind: 'materials', agentReview: reviewPolicy({ maxAttemptsPerVariant: 2, noProgressLimit: 4 }),
    }));
    const roundId = state.rounds.at(-1).id;
    state = await f.service.generateRound(state.projectId, { roundId });
    const ids = state.rounds.at(-1).variants.map((variant) => variant.id);
    const initial = agentReports(state);
    initial.reviews[1].results[0].status = 'fail';
    state = await f.service.recordAgentReview(state.projectId, initial);
    state = await f.service.prepareImageRepairs(state.projectId, imageRepairs(state));
    state = await f.service.generateRound(state.projectId, { roundId });
    state = await f.service.recordAgentReview(state.projectId, agentReports(state, 1, [ids[1]]));
    state = await f.service.amendAgentReviewBudget(state.projectId, { expectedRevision: state.revision, roundId,
        maxAttemptsPerVariant: 25, noProgressLimit: 4, authorization: 'User raised the total ceiling.' });
    state = await f.service.authorizeMaterialCampaign(state.projectId, {
        expectedRevision: state.revision, title: 'Expanded business review', authorization: 'User requested fresh business-purpose critics.',
        maxAttemptsPerVariant: 25, noProgressLimit: 4,
        scenarios: ids.map((imageId, index) => ({ imageId, scenarioId: `scenario-${index + 1}`, title: `Screen ${index + 1}`,
            purpose: 'Task-specific decision.', composition: 'Focused workspace.', executiveDecisions: 'Finance reviewer authority.' })),
    });
    const before = structuredClone(state.rounds.at(-1));
    const callsBefore = f.calls.length;
    const fresh = agentReports(state, 0, ids);
    fresh.reviews[0].results[0].status = 'fail';
    fresh.reviews[1].results[0].status = 'fail';
    await assert.rejects(f.service.reassessMaterialCampaign(state.projectId, { ...fresh, reviews: fresh.reviews.slice(1) }), { code: 'invalid_input' });
    await assert.rejects(f.service.reassessMaterialCampaign(state.projectId, { ...fresh,
        reviews: fresh.reviews.map((report, index) => index === 0 ? { ...report, imageHash: 'a'.repeat(64) } : report) }), { code: 'review_image_conflict' });
    state = await f.service.reassessMaterialCampaign(state.projectId, fresh);
    const round = state.rounds.at(-1);
    assert.equal(round.variants[0].reviewStatus, 'needs-repair');
    assert.equal(round.variants[1].noProgress, 1);
    assert.equal(f.calls.length, callsBefore);
    assert.equal(state.feedback.length, 1);
    assert.deepEqual(state.approvedMaterialIds, []);
    for (let index = 0; index < 5; index++) {
        assert.deepEqual(round.variants[index].attempts, before.variants[index].attempts);
        assert.deepEqual(round.variants[index].agentReviews.slice(0, -1), before.variants[index].agentReviews);
        assert.equal(round.variants[index].agentReviews.at(-1).baselineReassessment, true);
        assert.equal(round.variants[index].agentReviews.at(-1).improved, null);
    }
    assert.deepEqual(round.agentReview, { ...before.agentReview, status: 'needs-repair' });
    await assert.rejects(f.service.reassessMaterialCampaign(state.projectId, { ...fresh, expectedRevision: state.revision }), { code: 'reassessment_not_allowed' });
    for (let noProgress = 2; noProgress <= 4; noProgress++) {
        state = await f.service.prepareImageRepairs(state.projectId, imageRepairs(state));
        state = await f.service.generateRound(state.projectId, { roundId });
        const reviews = agentReports(state);
        reviews.reviews.find((report) => report.imageId === ids[1]).results[0].status = 'fail';
        state = await f.service.recordAgentReview(state.projectId, reviews);
        assert.equal(state.rounds.at(-1).variants[1].noProgress, noProgress);
    }
    const selected = state.rounds.at(-1).variants[0];
    assert.equal(selected.successfulAttemptId, selected.attempts[1].id);
    assert.notEqual(selected.successfulAttemptId, before.variants[0].successfulAttemptId);
    assert.equal(state.rounds.at(-1).variants[1].reviewReason, 'no-progress-limit');
    const resumed = await createWorkbench({ root: f.root, provider: f.provider });
    assert.deepEqual(await resumed.getState(state.projectId), state);
});

test('campaign reassessment respects human editing, submitted feedback and cancellation', async (t) => {
    for (const gate of ['draft', 'feedback', 'cancelled']) {
        const f = await fixture(t);
        let state = await completeExploration(f);
        state = await f.service.recordFeedback(state.projectId, feedback(state, { decision: 'approve-direction' }));
        state = await f.service.saveSpecification(state.projectId, { ...specification(state.revision),
            scenarios: Array.from({ length: 5 }, (_, index) => ({ id: `scenario-${index + 1}` })) });
        state = await f.service.planRound(state.projectId, plan(state.revision, {
            kind: 'materials', agentReview: reviewPolicy({ maxAttemptsPerVariant: 25, noProgressLimit: 4 }),
        }));
        const roundId = state.rounds.at(-1).id;
        state = await f.service.generateRound(state.projectId, { roundId });
        state = await f.service.recordAgentReview(state.projectId, agentReports(state, gate === 'cancelled' ? 1 : 0));
        const ids = state.rounds.at(-1).variants.map((variant) => variant.id);
        state = await f.service.authorizeMaterialCampaign(state.projectId, {
            expectedRevision: state.revision, title: 'Expanded review', authorization: 'User requested business-purpose critics.',
            maxAttemptsPerVariant: 25, noProgressLimit: 4,
            scenarios: ids.map((imageId, index) => ({ imageId, scenarioId: `scenario-${index + 1}`, title: `Screen ${index + 1}`,
                purpose: 'Business decision.', composition: 'Focused.', executiveDecisions: 'CFO review.' })),
        });
        if (gate === 'draft') state = await f.service.saveFeedbackDraft(state.projectId, {
            expectedRevision: state.revision, roundId, ratings: [], overall: 'Human editing.' });
        else if (gate === 'feedback') state = await f.service.recordFeedback(state.projectId, feedback(state));
        else state = await f.service.stopAgentReview(state.projectId, { expectedRevision: state.revision, roundId, reason: 'User stopped.' });
        await assert.rejects(f.service.reassessMaterialCampaign(state.projectId, agentReports(state, 0, ids)),
            { code: gate === 'feedback' ? 'round_not_current' : 'review_busy' });
        assert.equal(f.calls.length, 10);
    }
});

test('terminal review presents the best inspected attempt, not a later regression, and binds human feedback to it', async (t) => {
    const f = await fixture(t);
    let state = await reviewedGeneration(f, reviewPolicy({ maxAttemptsPerVariant: 2 }));
    const first = structuredClone(state.rounds[0].variants[0]);
    const input = agentReports(state);
    input.reviews[0].results[0].status = 'fail';
    state = await f.service.recordAgentReview(state.projectId, input);
    await assert.rejects(f.service.selectBestReviewedAttempts(state.projectId, {
        expectedRevision: state.revision, roundId: state.rounds[0].id,
    }), { code: 'agent_review_pending' });
    const originalReport = structuredClone(state.rounds[0].variants[0].agentReviews[0]);
    state = await f.service.prepareImageRepairs(state.projectId, imageRepairs(state));
    state = await f.service.generateRound(state.projectId, { roundId: state.rounds[0].id });
    const lastAttempt = state.rounds[0].variants[0].successfulAttemptId;
    state = await f.service.recordAgentReview(state.projectId, agentReports(state, 2));
    const variant = state.rounds[0].variants[0];
    assert.equal(state.rounds[0].agentReview.status, 'capped');
    assert.equal(variant.reviewStatus, 'capped');
    assert.equal(variant.reviewReason, 'attempt-limit');
    assert.equal(variant.successfulAttemptId, first.successfulAttemptId);
    assert.equal(variant.prompt, first.prompt);
    assert.equal(variant.noProgress, 1);
    assert.equal(variant.attempts.length, 2);
    assert.equal(variant.agentReviews.at(-1).attemptId, lastAttempt);
    assert.deepEqual(variant.agentReviews[0], originalReport);
    assert.equal(latestAgentReview(variant).id, originalReport.id);
    assert.equal(variant.presentation.passedChecks, 1);
    assert.equal(variant.presentation.totalChecks, 2);
    assert.equal(await f.service.resolveImage(state.projectId, first.id), path.join(f.base, first.imagePath));
    assert.equal(await f.service.resolveAttempt(state.projectId, first.id, lastAttempt), path.join(f.base, variant.attempts[1].imagePath));
    const resumed = await createWorkbench({ root: f.root, provider: f.provider });
    assert.deepEqual(await resumed.getState(state.projectId), state);
    assert.deepEqual(await resumed.selectBestReviewedAttempts(state.projectId, {
        expectedRevision: state.revision, roundId: state.rounds[0].id,
    }), state);
    const originalBindings = state.rounds[0].variants.map((item) => ({
        imageId: item.id, attemptId: item.successfulAttemptId, imageHash: item.sha256,
    }));
    const draft = feedback(state);
    delete draft.actor;
    delete draft.decision;
    state = await resumed.saveFeedbackDraft(state.projectId, draft);
    await assert.rejects(resumed.selectBestReviewedAttempts(state.projectId, {
        expectedRevision: state.revision, roundId: state.rounds[0].id,
    }), { code: 'review_busy' });
    state = await resumed.recordFeedback(state.projectId, feedback(state, { decision: 'approve-direction' }));
    assert.deepEqual(state.feedback[0].reviewedImages, originalBindings);
    await assert.rejects(resumed.selectBestReviewedAttempts(state.projectId, {
        expectedRevision: state.revision, roundId: state.rounds[0].id,
    }), { code: 'round_not_current' });
    await resumed.generateRound(state.projectId, { roundId: state.rounds[0].id });
    assert.deepEqual(await resumed.getState(state.projectId), state);
    assert.equal(f.calls.length, 6);
});

test('best reviewed attempt ranking counts all unresolved checks and uses stable earlier ties', () => {
    const attempts = Array.from({ length: 4 }, (_, index) => ({
        id: `attempt-${index}`, status: 'succeeded', sha256: `${index}`.repeat(64),
    }));
    const reports = [
        { attemptId: attempts[0].id, imageHash: attempts[0].sha256, results: [{ status: 'fail' }, { status: 'pass' }] },
        { attemptId: attempts[1].id, imageHash: attempts[1].sha256, results: [{ status: 'pass' }, { status: 'fail' }] },
        { attemptId: attempts[2].id, imageHash: attempts[2].sha256, results: [{ status: 'blocked' }, { status: 'pass' }] },
        { attemptId: attempts[3].id, imageHash: 'x'.repeat(64), results: [{ status: 'pass' }, { status: 'pass' }] },
    ];
    const variant = { attempts, agentReviews: reports };
    assert.equal(bestReviewedAttempt(variant).attempt.id, attempts[0].id);
    reports[1].results[1].status = 'pass';
    assert.equal(bestReviewedAttempt(variant).attempt.id, attempts[1].id);
    attempts[1].status = 'unknown';
    assert.equal(bestReviewedAttempt(variant).attempt.id, attempts[0].id);
    assert.equal(bestReviewedAttempt({ attempts, agentReviews: [] }), null);
});

test('a blocked terminal review keeps its stop reason when presentation selects an earlier repairable attempt', async (t) => {
    const f = await fixture(t);
    let state = await reviewedGeneration(f);
    const first = state.rounds[0].variants[0].successfulAttemptId;
    const original = agentReports(state);
    original.reviews[0].results[0].status = 'fail';
    state = await f.service.recordAgentReview(state.projectId, original);
    const baseline = structuredClone(state.rounds[0].variants[0].bestAgentReview);
    state = await f.service.prepareImageRepairs(state.projectId, imageRepairs(state));
    state = await f.service.generateRound(state.projectId, { roundId: state.rounds[0].id });
    const blocked = agentReports(state);
    blocked.reviews[0].results[0].status = 'blocked';
    state = await f.service.recordAgentReview(state.projectId, blocked);
    assert.equal(state.rounds[0].variants[0].successfulAttemptId, first);
    assert.equal(latestAgentReview(state.rounds[0].variants[0]).verdict, 'needs-repair');
    assert.equal(state.rounds[0].variants[0].reviewStatus, 'blocked');
    assert.equal(state.rounds[0].agentReview.status, 'blocked');
    assert.deepEqual(state.rounds[0].variants[0].bestAgentReview, baseline);
    assert.deepEqual(await f.service.getState(state.projectId), state);
    await assert.rejects(f.service.prepareImageRepairs(state.projectId,
        imageRepairs(state, [state.rounds[0].variants[0].id])), { code: 'repair_not_allowed' });
});

test('best-attempt adoption for existing finished rounds is revision guarded and verifies stored bytes', async (t) => {
    const f = await fixture(t);
    let state = await reviewedGeneration(f, reviewPolicy({ maxAttemptsPerVariant: 2 }));
    const reports = agentReports(state);
    reports.reviews[0].results[0].status = 'fail';
    state = await f.service.recordAgentReview(state.projectId, reports);
    const first = structuredClone(state.rounds[0].variants[0]);
    state = await f.service.prepareImageRepairs(state.projectId, imageRepairs(state));
    state = await f.service.generateRound(state.projectId, { roundId: state.rounds[0].id });
    const replacement = structuredClone(state.rounds[0].variants[0]);
    state = await f.service.recordAgentReview(state.projectId, agentReports(state, 2));
    // Emulate a pre-selection-policy snapshot without changing immutable attempts or reports.
    Object.assign(state.rounds[0].variants[0], { successfulAttemptId: replacement.successfulAttemptId,
        imagePath: replacement.imagePath, sha256: replacement.sha256, prompt: replacement.prompt });
    for (const variant of state.rounds[0].variants) delete variant.presentation;
    await writeFile(path.join(f.base, 'project.json'), JSON.stringify(state));
    const selection = { expectedRevision: state.revision, roundId: state.rounds[0].id };
    await assert.rejects(f.service.selectBestReviewedAttempts(state.projectId, {
        ...selection, expectedRevision: state.revision - 1,
    }), { code: 'revision_conflict' });
    await writeFile(path.join(f.base, first.imagePath), Buffer.from('corrupt'));
    await assert.rejects(f.service.selectBestReviewedAttempts(state.projectId, selection));
    assert.equal((await f.service.getState(state.projectId)).revision, state.revision);
    await writeFile(path.join(f.base, first.imagePath), buffer);
    const selected = await f.service.selectBestReviewedAttempts(state.projectId, selection);
    assert.equal(selected.revision, state.revision + 1);
    assert.equal(selected.rounds[0].variants[0].successfulAttemptId, first.successfulAttemptId);
    assert.equal(selected.rounds[0].agentReview.status, 'capped');
    assert.equal(f.calls.length, 6);
});

test('blocked checks and cancelled reviews are not passes or authorization for repairs', async (t) => {
    const f = await fixture(t);
    let state = await reviewedGeneration(f);
    const reports = agentReports(state);
    reports.reviews[0].results[0].status = 'blocked';
    reports.reviews[0].results[0].observation = 'Required evidence could not be inspected.';
    state = await f.service.recordAgentReview(state.projectId, reports);
    assert.equal(state.rounds[0].agentReview.status, 'blocked');
    await assert.rejects(f.service.prepareImageRepairs(state.projectId, imageRepairs(state, [state.rounds[0].variants[0].id])), { code: 'repair_not_allowed' });
    const other = await fixture(t);
    let active = await reviewedGeneration(other);
    const initial = active.rounds[0].variants[0];
    const failed = agentReports(active);
    failed.reviews[0].results[0].status = 'fail';
    active = await other.service.recordAgentReview(active.projectId, failed);
    active = await other.service.prepareImageRepairs(active.projectId, imageRepairs(active));
    active = await other.service.stopAgentReview(active.projectId, {
        expectedRevision: active.revision, roundId: active.rounds[0].id, reason: 'User cancelled the mock loop.',
    });
    assert.equal(active.rounds[0].agentReview.status, 'cancelled');
    assert.equal(active.rounds[0].status, 'complete');
    assert.equal(active.rounds[0].variants[0].successfulAttemptId, initial.successfulAttemptId);
    assert.equal(active.rounds[0].variants[0].prompt, initial.prompt);
    assert.equal(other.calls.length, 5);
    await other.service.generateRound(active.projectId, { roundId: active.rounds[0].id });
    assert.equal(other.calls.length, 5);
    assert.equal(active.feedback.length, 0);
    assert.deepEqual(active.approvedDirectionIds, []);
});

test('failed and unknown transport reservations consume review budget and still need explicit retry acknowledgment', async (t) => {
    const f = await fixture(t, async () => {
        throw new FoundryError('unknown_outcome', 'Mock unknown outcome.', { unknownOutcome: true });
    });
    const planned = await f.service.planRound(f.state.projectId, plan(f.state.revision, { agentReview: reviewPolicy({ maxAttemptsPerVariant: 2 }) }));
    let state = await f.service.generateRound(planned.projectId, { roundId: planned.rounds[0].id });
    assert.equal(f.calls.length, 5);
    await assert.rejects(f.service.generateRound(state.projectId, { roundId: state.rounds[0].id, retryFailed: true }), { code: 'unknown_acknowledgement_required' });
    state = await f.service.generateRound(state.projectId, { roundId: state.rounds[0].id, retryFailed: true, acknowledgeUnknown: true });
    assert.equal(f.calls.length, 10);
    assert.equal(state.rounds[0].agentReview.status, 'capped');
    await assert.rejects(f.service.generateRound(state.projectId, { roundId: state.rounds[0].id, retryFailed: true, acknowledgeUnknown: true }), { code: 'review_capped' });
    assert.equal(f.calls.length, 10);
    assert(state.rounds[0].variants.every((item) => item.attempts[1].acknowledgedUnknown));
});

test('capped unknown repair restores known artwork without losing its uncertain charge or failed review', async (t) => {
    const f = await fixture(t, async (_request, number) => {
        if (number > 5) throw new FoundryError('unknown_outcome', 'Synthetic uncertain repair.', { unknownOutcome: true });
        return { buffer, extension: 'png' };
    });
    let state = await reviewedGeneration(f, reviewPolicy({ maxAttemptsPerVariant: 2 }));
    const first = structuredClone(state.rounds[0].variants[0]);
    const reports = agentReports(state);
    reports.reviews[0].results[0].status = 'fail';
    state = await f.service.recordAgentReview(state.projectId, reports);
    state = await f.service.prepareImageRepairs(state.projectId, imageRepairs(state));
    state = await f.service.generateRound(state.projectId, { roundId: state.rounds[0].id });
    const restored = state.rounds[0].variants[0];
    assert.equal(state.rounds[0].status, 'complete');
    assert.equal(state.rounds[0].agentReview.status, 'capped');
    assert.equal(restored.reviewStatus, 'capped');
    assert.equal(restored.successfulAttemptId, first.successfulAttemptId);
    assert.equal(restored.prompt, first.prompt);
    assert.equal(restored.attempts.length, 2);
    assert.equal(restored.attempts[1].status, 'unknown');
    assert.equal(restored.attempts[1].error.unknownOutcome, true);
    assert.equal(restored.agentReviews[0].verdict, 'needs-repair');
    assert.equal(await f.service.resolveImage(state.projectId, first.id), path.join(f.base, first.imagePath));
    await f.service.generateRound(state.projectId, { roundId: state.rounds[0].id, retryFailed: true, acknowledgeUnknown: true });
    assert.equal(f.calls.length, 6);
});

test('review policy drift is rejected and explicit pre-generation cancellation prevents paid work', async (t) => {
    const f = await fixture(t);
    let state = await f.service.planRound(f.state.projectId, plan(f.state.revision, { agentReview: reviewPolicy() }));
    state = await f.service.stopAgentReview(state.projectId, {
        expectedRevision: state.revision, roundId: state.rounds[0].id, reason: 'Stop before spending.',
    });
    await assert.rejects(f.service.generateRound(state.projectId, { roundId: state.rounds[0].id }), { code: 'review_stopped' });
    assert.equal(f.calls.length, 0);
    const saved = await readFile(path.join(f.base, 'project.json'));
    state.rounds[0].agentReview.criteria[0].passCondition = 'Weakened requirement.';
    await writeFile(path.join(f.base, 'project.json'), JSON.stringify(state));
    await assert.rejects(f.service.getState(state.projectId), { code: 'invalid_storage' });
    await writeFile(path.join(f.base, 'project.json'), saved);
});

test('material review packets bind selected original references and the generation specification', async (t) => {
    const f = await fixture(t);
    let state = await planMaterials(f);
    const roundId = state.rounds.at(-1).id;
    state = await f.service.configureAgentReview(state.projectId, {
        expectedRevision: state.revision, roundId, policy: reviewPolicy(),
    });
    state = await f.service.generateRound(state.projectId, { roundId });
    const packet = await f.service.getAgentReviewPacket(state.projectId, { roundId });
    assert.deepEqual(packet.specification, state.rounds.at(-1).specificationSnapshot);
    assert.equal(packet.images[0].references[0].imageId, state.approvedDirectionIds[0]);
    state = await f.service.recordAgentReview(state.projectId, agentReports(state, 1));
    const references = structuredClone(state.rounds.at(-1).variants[0].referenceLineage);
    state = await f.service.prepareImageRepairs(state.projectId, imageRepairs(state));
    state = await f.service.generateRound(state.projectId, { roundId });
    assert.deepEqual(state.rounds.at(-1).variants[0].referenceLineage, references);
    assert.equal(f.calls.at(-1).references.length, 1);
});

test('review opt-in on existing output preserves prior paid counts and cannot mutate human feedback or drafts', async (t) => {
    const f = await fixture(t);
    let state = await completeExploration(f);
    assert.equal(state.rounds[0].agentReview, undefined);
    state = await f.service.configureAgentReview(state.projectId, {
        expectedRevision: state.revision, roundId: state.rounds[0].id, policy: reviewPolicy({ maxAttemptsPerVariant: 1 }),
    });
    state = await f.service.recordAgentReview(state.projectId, agentReports(state, 1));
    assert.equal(state.rounds[0].agentReview.status, 'capped');
    assert.equal(f.calls.length, 5);
    state = await f.service.recordFeedback(state.projectId, feedback(state));
    await assert.rejects(f.service.prepareImageRepairs(state.projectId, imageRepairs(state, [state.rounds[0].variants[0].id])), { code: 'round_not_current' });
    const other = await fixture(t);
    let draft = await completeExploration(other);
    const input = feedback(draft);
    draft = await other.service.saveFeedbackDraft(draft.projectId, {
        expectedRevision: draft.revision, roundId: input.roundId, ratings: input.ratings, overall: input.overall,
    });
    await assert.rejects(other.service.configureAgentReview(draft.projectId, {
        expectedRevision: draft.revision, roundId: draft.rounds[0].id, policy: reviewPolicy(),
    }), { code: 'review_busy' });
});

test('symlink/junction project paths cannot escape the repository', async (t) => {
    const f = await fixture(t);
    const outside = path.join(f.root, 'outside');
    await mkdir(outside);
    const link = path.join(f.root, '.design-workbench', 'projects', 'linked-design');
    try { await symlink(outside, link, process.platform === 'win32' ? 'junction' : 'dir'); } catch (error) {
        if (error.code === 'EPERM') { t.skip('Symlink creation is not permitted on this machine.'); return; }
        throw error;
    }
    await assert.rejects(f.service.openProject({ projectId: 'linked-design', title: 'Unsafe', brief: 'Unsafe' }), { code: 'unsafe_path' });
    await assert.rejects(f.service.getState('linked-design'), { code: 'unsafe_path' });
    assert.deepEqual(await readdir(outside), []);
});
