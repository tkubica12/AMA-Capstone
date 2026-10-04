const text = { type: "string", minLength: 1, maxLength: 24000 };
const id = { type: "string", pattern: "^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$" };
const revision = { type: "integer", minimum: 0 };
const object = (properties, required = Object.keys(properties)) => ({
    type: "object", properties, required, additionalProperties: false,
});

const hash = { type: "string", pattern: "^[a-f0-9]{64}$" };
const evidence = {
    type: "array", maxItems: 32, items: object({
        id, kind: { enum: ["image", "document", "web"] },
        locator: { type: "string", minLength: 1, maxLength: 4000 },
        description: { type: "string", minLength: 1, maxLength: 6000 },
        sha256: hash,
    }, ["id", "kind", "locator", "description"]),
};
export const agentReviewPolicySchema = object({
    criteria: { type: "array", minItems: 1, maxItems: 32, items: object({
        id, passCondition: { type: "string", minLength: 1, maxLength: 6000 },
    }) },
    evidence,
    maxAttemptsPerVariant: { type: "integer", minimum: 1, maximum: 25, default: 5 },
    noProgressLimit: { type: "integer", minimum: 1, maximum: 25, default: 3 },
}, ["criteria"]);

export const configureAgentReviewSchema = object({ expectedRevision: revision, roundId: id, policy: agentReviewPolicySchema });
export const amendAgentReviewBudgetSchema = object({
    expectedRevision: revision, roundId: id,
    maxAttemptsPerVariant: { type: "integer", minimum: 1, maximum: 25 },
    noProgressLimit: { type: "integer", minimum: 1, maximum: 25 },
    authorization: { type: "string", minLength: 1, maxLength: 8000 },
});
export const materialCampaignSchema = object({
    expectedRevision: revision, title: text, authorization: text,
    maxAttemptsPerVariant: { type: "integer", minimum: 1, maximum: 25 },
    noProgressLimit: { type: "integer", minimum: 1, maximum: 25 },
    scenarios: { type: "array", minItems: 5, maxItems: 100, items: object({
        scenarioId: id, title: text, purpose: text, composition: text, executiveDecisions: text,
        imageId: id,
    }, ["scenarioId", "title", "purpose", "composition", "executiveDecisions"]) },
});
export const agentReviewPacketSchema = object({
    roundId: id, imageIds: { type: "array", minItems: 1, maxItems: 5, uniqueItems: true, items: id },
}, ["roundId"]);
export const extendMaterialCampaignSchema = object({
    expectedRevision: revision, campaignId: id, title: text, authorization: text,
    maxAttemptsPerVariant: { type: "integer", minimum: 1, maximum: 25 },
    noProgressLimit: { type: "integer", minimum: 1, maximum: 25 },
    scenarios: { type: "array", minItems: 5, maxItems: 100, items: object({
        scenarioId: id, title: text, purpose: text, composition: text, executiveDecisions: text,
        canonicalScenario: { type: "object", properties: { id }, required: ["id"], additionalProperties: true },
    }) },
});
export const reviseMaterialRoundSchema = object({
    expectedRevision: revision, campaignId: id, roundId: id, authorization: text, rationale: text,
    styleGuideAddendum: { type: "string", minLength: 1, maxLength: 12000 },
    criteria: agentReviewPolicySchema.properties.criteria,
    variants: { type: "array", minItems: 5, maxItems: 5, items: object({
        imageId: id, prompt: text, composition: { type: "string", minLength: 1, maxLength: 8000 },
        canonicalScenario: { type: "object", properties: { id }, required: ["id"], additionalProperties: true },
    }) },
});
export const agentReportSchema = object({
    expectedRevision: revision, roundId: id,
    reviews: { type: "array", minItems: 1, maxItems: 5, items: object({
        imageId: id, attemptId: id, imageHash: hash,
        checker: { type: "string", minLength: 1, maxLength: 200 },
        evidence,
        results: { type: "array", minItems: 1, maxItems: 32, items: object({
            checkId: id, status: { enum: ["pass", "fail", "blocked"] },
            observation: { type: "string", minLength: 1, maxLength: 6000 },
            evidenceIds: { type: "array", minItems: 1, maxItems: 32, uniqueItems: true, items: id },
        }) },
    }, ["imageId", "attemptId", "imageHash", "checker", "results"]) },
});
export const campaignReassessmentSchema = agentReportSchema;
export const imageRepairsSchema = object({
    expectedRevision: revision, roundId: id,
    repairs: { type: "array", minItems: 1, maxItems: 5, items: object({
        imageId: id, reviewId: id, prompt: text,
        rationale: { type: "string", minLength: 1, maxLength: 8000 },
        addresses: { type: "array", minItems: 1, maxItems: 32, uniqueItems: true, items: id },
    }) },
});
export const stopAgentReviewSchema = object({
    expectedRevision: revision, roundId: id, reason: { type: "string", minLength: 1, maxLength: 8000 },
});
export const selectBestReviewedAttemptsSchema = object({ expectedRevision: revision, roundId: id });

export const openSchema = object({
    projectId: { type: "string", pattern: "^[a-z0-9][a-z0-9-]{0,63}$" },
    title: { type: "string", maxLength: 200 },
    brief: text,
    aiTestMode: { type: "boolean", default: false },
}, ["projectId"]);

export const planSchema = object({
    expectedRevision: revision,
    kind: { enum: ["exploration", "materials"] },
    campaignId: id,
    rationale: text,
    agentReview: agentReviewPolicySchema,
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
            scenarioId: id,
        }, ["title", "prompt", "referenceIds"]),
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
