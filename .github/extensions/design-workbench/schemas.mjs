const text = { type: "string", minLength: 1, maxLength: 24000 };
const id = { type: "string", pattern: "^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$" };
const revision = { type: "integer", minimum: 0 };
const object = (properties, required = Object.keys(properties)) => ({
    type: "object", properties, required, additionalProperties: false,
});

export const openSchema = object({
    projectId: { type: "string", pattern: "^[a-z0-9][a-z0-9-]{0,63}$" },
    title: { type: "string", maxLength: 200 },
    brief: text,
    aiTestMode: { type: "boolean", default: false },
}, ["projectId"]);

export const planSchema = object({
    expectedRevision: revision,
    kind: { enum: ["exploration", "materials"] },
    rationale: text,
    settings: object({
        model: { type: "string", minLength: 1, maxLength: 128 },
        size: { type: "string", pattern: "^[0-9]+x[0-9]+$" },
        quality: { enum: ["low", "medium", "high", "xhigh", "max", "auto"] },
    }, []),
    variants: {
        type: "array", minItems: 5, maxItems: 5,
        items: object({
            title: { type: "string", minLength: 1, maxLength: 200 },
            prompt: text,
            referenceIds: { type: "array", maxItems: 8, uniqueItems: true, items: id },
        }),
    },
}, ["expectedRevision", "kind", "rationale", "variants"]);

export const generationSchema = object({
    roundId: id,
    retryFailed: { type: "boolean", default: false },
    acknowledgeUnknown: { type: "boolean", default: false },
}, ["roundId"]);

export const feedbackSchema = object({
    expectedRevision: revision,
    roundId: id,
    ratings: {
        type: "array", minItems: 5, maxItems: 5,
        items: object({
            imageId: id,
            score: { type: "integer", minimum: 1, maximum: 10 },
            likes: { type: "string", maxLength: 6000 },
            dislikes: { type: "string", maxLength: 6000 },
            selected: { type: "boolean" },
        }, ["imageId", "score"]),
    },
    overall: { type: "string", maxLength: 12000 },
    decision: { enum: ["iterate", "approve-direction", "approve-materials"] },
}, ["expectedRevision", "roundId", "ratings", "decision"]);

export const specificationSchema = object({
    expectedRevision: revision,
    styleGuide: text,
    scene: { type: "object", minProperties: 1 },
    scenarios: { type: "array", minItems: 1, items: { type: "object", minProperties: 1 } },
    acceptance: { type: "object", minProperties: 1 },
});

export const frameworkProposalSchema = object({
    contract: { type: "object", minProperties: 1 },
    scenarios: { type: "array", minItems: 1, items: { type: "object", minProperties: 1 } },
});

export const contractApprovalSchema = object({
    proposalId: id,
    expectedProposalHash: { type: "string", pattern: "^[a-f0-9]{64}$" },
    expectedSourceSpecificationHash: { type: "string", pattern: "^[a-f0-9]{64}$" },
    calibrationConfirmed: { const: true },
    guardsConfirmed: { const: true },
});
