import { createHash } from 'node:crypto';

export class AgentReviewError extends Error {
    constructor(message, code = 'invalid_agent_review', status = 400) {
        super(message);
        this.code = code;
        this.status = status;
    }
}

function requireValue(condition, message) {
    if (!condition) throw new AgentReviewError(message);
}

function object(value, keys, label) {
    requireValue(value && typeof value === 'object' && !Array.isArray(value)
        && [Object.prototype, null].includes(Object.getPrototypeOf(value)), `${label} must be an object.`);
    requireValue(Object.keys(value).every((key) => keys.includes(key)), `${label} contains unsupported fields.`);
}

function text(value, label, maximum = 6000) {
    requireValue(typeof value === 'string' && value.trim() && value.length <= maximum, `${label} must be nonempty text of at most ${maximum} characters.`);
    return value.trim();
}

function identifier(value, label) {
    const result = text(value, label, 128);
    requireValue(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(result), `${label} must be an identifier.`);
    return result;
}

export function reviewEvidence(input = []) {
    requireValue(Array.isArray(input) && input.length <= 32, 'Provide up to 32 optional evidence records.');
    const seen = new Set(['generated-image']);
    return Array.from(input, (item) => {
        object(item, ['id', 'kind', 'locator', 'description', 'sha256'], 'Evidence');
        const id = identifier(item.id, 'Evidence ID');
        requireValue(!seen.has(id), 'Evidence IDs must be distinct; generated-image is reserved.');
        seen.add(id);
        requireValue(['image', 'document', 'web'].includes(item.kind), 'Evidence kind must be image, document, or web.');
        const locator = text(item.locator, 'Evidence locator', 4000);
        if (item.kind === 'web') {
            let url;
            try { url = new URL(locator); } catch { throw new AgentReviewError('Web evidence needs an HTTP(S) URL.'); }
            requireValue(['http:', 'https:'].includes(url.protocol) && !url.username && !url.password, 'Web evidence needs an HTTP(S) URL without credentials.');
        }
        if (item.sha256 !== undefined) requireValue(/^[a-f0-9]{64}$/.test(item.sha256), 'Evidence hash must be a SHA-256 digest.');
        return { id, kind: item.kind, locator, description: text(item.description, 'Evidence description'),
            ...(item.sha256 === undefined ? {} : { sha256: item.sha256 }) };
    });
}

export function createAgentReview(input) {
    object(input, ['criteria', 'evidence', 'maxAttemptsPerVariant', 'noProgressLimit'], 'Agent review policy');
    const maxAttemptsPerVariant = input.maxAttemptsPerVariant ?? 5;
    const noProgressLimit = input.noProgressLimit ?? 3;
    requireValue(Number.isInteger(maxAttemptsPerVariant) && maxAttemptsPerVariant >= 1 && maxAttemptsPerVariant <= 25, 'Agent review allows 1-25 authorized paid attempts per variant, including initial generation and retries.');
    requireValue(Number.isInteger(noProgressLimit) && noProgressLimit >= 1 && noProgressLimit <= 25, 'No-progress limit must be 1-25 consecutive reviewed repairs.');
    requireValue(Array.isArray(input.criteria) && input.criteria.length >= 1 && input.criteria.length <= 32, 'Provide 1-32 concrete review criteria.');
    const seen = new Set();
    const criteria = Array.from(input.criteria, (item) => {
        object(item, ['id', 'passCondition'], 'Review criterion');
        const id = identifier(item.id, 'Criterion ID');
        requireValue(!seen.has(id), 'Review criterion IDs must be distinct.');
        seen.add(id);
        return { id, passCondition: text(item.passCondition, 'Pass condition') };
    });
    const policy = { criteria, evidence: reviewEvidence(input.evidence), maxAttemptsPerVariant, noProgressLimit };
    return { ...policy, policyHash: createHash('sha256').update(JSON.stringify(policy)).digest('hex'),
        status: 'awaiting-generation', configuredAt: new Date().toISOString() };
}

export function verifyAgentReviewPolicy(policy) {
    const normalized = createAgentReview({
        criteria: policy.criteria, evidence: policy.evidence,
        maxAttemptsPerVariant: policy.maxAttemptsPerVariant, noProgressLimit: policy.noProgressLimit,
    });
    if (normalized.policyHash !== policy.policyHash
        || !['awaiting-generation', 'awaiting-review', 'needs-repair', 'passed', 'blocked', 'capped', 'cancelled'].includes(policy.status)) {
        throw new AgentReviewError('Stored agent review policy is invalid or changed after configuration.', 'invalid_storage', 409);
    }
    let previous;
    for (const amendment of policy.budgetAmendments ?? []) {
        const from = createAgentReview(amendment.previousPolicy);
        const to = createAgentReview({ ...amendment.previousPolicy, ...amendment.limits });
        if (from.policyHash !== amendment.previousPolicyHash || to.policyHash !== amendment.policyHash
            || (previous && previous !== from.policyHash)
            || JSON.stringify(from.criteria) !== JSON.stringify(normalized.criteria)
            || JSON.stringify(from.evidence) !== JSON.stringify(normalized.evidence)
            || to.maxAttemptsPerVariant < from.maxAttemptsPerVariant
            || to.noProgressLimit < from.noProgressLimit
            || !amendment.authorization?.trim() || amendment.actor !== 'user-directed') {
            throw new AgentReviewError('Stored review budget amendment history is invalid.', 'invalid_storage', 409);
        }
        previous = to.policyHash;
    }
    if (previous && previous !== policy.policyHash) {
        throw new AgentReviewError('Review policy does not match its budget amendment history.', 'invalid_storage', 409);
    }
    if (policy.userRevision) {
        const revision = policy.userRevision;
        verifyAgentReviewPolicy(revision.previousPolicy);
        const initial = createAgentReview(revision.policy);
        const source = revision.previousPolicy;
        if (revision.actor !== 'user-directed' || !revision.authorization?.trim()
            || initial.policyHash !== revision.policyHash
            || source.maxAttemptsPerVariant !== initial.maxAttemptsPerVariant
            || source.noProgressLimit !== initial.noProgressLimit
            || JSON.stringify(source.evidence) !== JSON.stringify(initial.evidence)
            || JSON.stringify(initial.criteria) !== JSON.stringify(normalized.criteria)
            || (!policy.budgetAmendments?.length && initial.policyHash !== policy.policyHash)) {
            throw new AgentReviewError('User-directed design revision changed limits or lost its policy provenance.', 'invalid_storage', 409);
        }
    }
}

export function latestAgentReview(variant) {
    if (!variant.successfulAttemptId || !variant.sha256) return null;
    return variant.agentReviews?.findLast((review) => review.attemptId === variant.successfulAttemptId
        && review.imageHash === variant.sha256 && (!variant.reviewScopeId || review.scopeId === variant.reviewScopeId)) ?? null;
}

export function bestReviewedAttempt(variant) {
    let best = null;
    for (const attempt of variant.attempts ?? []) {
        if (attempt.status !== 'succeeded' || !attempt.sha256) continue;
        const review = variant.agentReviews?.findLast((item) => item.attemptId === attempt.id && item.imageHash === attempt.sha256
            && (!variant.reviewScopeId || item.scopeId === variant.reviewScopeId));
        if (!review) continue;
        const unresolved = review.results.filter((item) => item.status !== 'pass').length;
        const blocked = review.results.filter((item) => item.status === 'blocked').length;
        if (!best || unresolved < best.unresolved || (unresolved === best.unresolved && blocked < best.blocked)) {
            best = { attempt, review, unresolved, blocked };
        }
    }
    return best;
}

export function agentReviewFinished(round) {
    return !round.agentReview || ['passed', 'capped', 'blocked', 'cancelled'].includes(round.agentReview.status);
}

export function refreshAgentReview(round) {
    const policy = round.agentReview;
    if (!policy) return;
    if (policy.status === 'cancelled') return;
    for (const variant of round.variants) {
        if (variant.presentation?.selection === 'best-reviewed') continue;
        const latest = latestAgentReview(variant);
        variant.reviewStatus = variant.status === 'succeeded'
            ? latest?.verdict ?? 'awaiting-review' : 'awaiting-generation';
        if (variant.reviewStatus === 'needs-repair' && (variant.noProgress ?? 0) >= policy.noProgressLimit) {
            variant.reviewStatus = 'capped';
            variant.reviewReason = 'no-progress-limit';
        } else if (!['passed', 'blocked', 'awaiting-review'].includes(variant.reviewStatus)
            && variant.status !== 'generating' && variant.attempts.length >= policy.maxAttemptsPerVariant) {
            variant.reviewStatus = 'capped';
            variant.reviewReason = 'attempt-limit';
        } else {
            delete variant.reviewReason;
        }
    }
    const statuses = round.variants.map((variant) => variant.reviewStatus);
    policy.status = statuses.every((status) => status === 'passed') ? 'passed'
        : statuses.includes('awaiting-generation') ? 'awaiting-generation'
            : statuses.includes('awaiting-review') ? 'awaiting-review'
                : statuses.includes('needs-repair') ? 'needs-repair'
                    : statuses.includes('blocked') ? 'blocked' : 'capped';
}

export function validateAgentReport(input, policy) {
    object(input, ['imageId', 'attemptId', 'imageHash', 'checker', 'results', 'evidence'], 'Agent report');
    const imageId = identifier(input.imageId, 'Image ID');
    const attemptId = identifier(input.attemptId, 'Attempt ID');
    requireValue(typeof input.imageHash === 'string' && /^[a-f0-9]{64}$/.test(input.imageHash), 'Report needs the inspected image SHA-256.');
    const evidence = reviewEvidence(input.evidence);
    const evidenceIds = new Set(['generated-image', ...policy.evidence.map((item) => item.id)]);
    for (const item of evidence) {
        requireValue(!evidenceIds.has(item.id), 'Report evidence IDs must not shadow policy evidence.');
        evidenceIds.add(item.id);
    }
    requireValue(Array.isArray(input.results) && input.results.length === policy.criteria.length, 'Review every configured criterion exactly once.');
    const seen = new Set();
    const results = Array.from(input.results, (item) => {
        object(item, ['checkId', 'status', 'observation', 'evidenceIds'], 'Check result');
        requireValue(policy.criteria.some((criterion) => criterion.id === item.checkId) && !seen.has(item.checkId), 'Results need distinct configured criterion IDs.');
        seen.add(item.checkId);
        requireValue(['pass', 'fail', 'blocked'].includes(item.status), 'Check status must be pass, fail, or blocked.');
        requireValue(Array.isArray(item.evidenceIds) && item.evidenceIds.length >= 1
            && item.evidenceIds.length <= 32 && new Set(item.evidenceIds).size === item.evidenceIds.length
            && item.evidenceIds.every((id) => evidenceIds.has(id)), 'Each result must cite inspected evidence IDs, including generated-image when relevant.');
        return { checkId: item.checkId, status: item.status,
            observation: text(item.observation, 'Observed result'), evidenceIds: [...item.evidenceIds] };
    });
    return { imageId, attemptId, imageHash: input.imageHash, checker: text(input.checker, 'Checker identity', 200), results, evidence };
}

export function applyAgentReport(variant, report) {
    const failures = report.results.filter((item) => item.status !== 'pass').map((item) => item.checkId);
    const passed = report.results.filter((item) => item.status === 'pass').map((item) => item.checkId);
    const best = variant.bestAgentReview;
    const baseline = Boolean(variant.userRevisionBaselinePending);
    const improved = baseline ? null : !best || (failures.length < best.failures.length && best.passed.every((id) => passed.includes(id)));
    if (!baseline) variant.noProgress = improved ? 0 : (variant.noProgress ?? 0) + 1;
    if (baseline || improved) variant.bestAgentReview = { failures, passed };
    if (baseline) {
        report.baselineUserRevision = true;
        delete variant.userRevisionBaselinePending;
    }
    report.verdict = report.results.some((item) => item.status === 'blocked') ? 'blocked'
        : failures.length ? 'needs-repair' : 'passed';
    report.noProgress = variant.noProgress;
    report.improved = improved;
    (variant.agentReviews ??= []).push(report);
}
