import { bestReviewedAttempt, latestAgentReview } from "./agent-review.mjs";

export function summarizeMaterialOverview(project) {
    const campaign = project.materialCampaign;
    if (!campaign) return [];
    const variants = project.rounds.filter((round) => round.campaignId === campaign.id).flatMap((round) => round.variants);
    return campaign.scenarios.map((scenario) => {
        const variant = variants.find((entry) => entry.scenarioId === scenario.scenarioId);
        const best = variant && bestReviewedAttempt(variant);
        return { ...scenario, imageId: variant?.id ?? null, status: variant?.reviewStatus ?? variant?.status ?? "not-generated",
            attemptsUsed: variant?.attempts.length ?? 0, noProgress: variant?.noProgress ?? 0,
            bestReviewed: best ? { attemptId: best.attempt.id, imageHash: best.attempt.sha256,
                attemptNumber: best.attempt.number, reviewId: best.review.id,
                passedChecks: best.review.results.length - best.unresolved, totalChecks: best.review.results.length } : null };
    });
}

export function summarizeProject(project) {
    return {
        projectId: project.projectId,
        title: project.title,
        brief: project.brief,
        revision: project.revision,
        phase: project.phase,
        aiTestMode: project.aiTestMode,
        materialCampaign: project.materialCampaign ?? null,
        rounds: project.rounds.map((round) => ({
            id: round.id,
            kind: round.kind,
            status: round.status,
            rationale: round.rationale,
            settings: round.settings,
            agentReview: round.agentReview ?? null,
            campaignId: round.campaignId ?? null,
            activeSpecificationRevision: round.activeSpecificationRevision ?? round.specificationRevision ?? null,
            userDesignRevisions: (round.designRevisions ?? []).map(({ id, specificationRevision, authorization, rationale }) =>
                ({ id, specificationRevision, authorization, rationale })),
            variants: round.variants.map(({ id, scenarioId, title, status, referenceIds, imagePath, successfulAttemptId, sha256, width, height, error, attempts, reviewStatus, reviewReason, noProgress, agentReviews, pendingRepair, presentation, reviewScopeId }) => ({
                id, scenarioId, title, status, referenceIds, imagePath, successfulAttemptId, sha256, width, height, error,
                attemptsUsed: attempts?.length ?? 0, reviewStatus, reviewReason, noProgress,
                presentation: presentation ?? null,
                reviewScopeId: reviewScopeId ?? null,
                currentAgentReview: latestAgentReview({ successfulAttemptId, sha256, agentReviews, reviewScopeId }),
                latestAgentReview: agentReviews?.at(-1) ?? null,
                latestAgentReviewIsCurrent: Boolean(agentReviews?.length
                    && agentReviews.at(-1).attemptId && agentReviews.at(-1).imageHash
                    && agentReviews.at(-1).attemptId === successfulAttemptId
                    && agentReviews.at(-1).imageHash === sha256),
                pendingRepairId: pendingRepair?.id ?? null,
            })),
        })),
        latestFeedback: project.feedback.at(-1) ?? null,
        feedbackHistory: project.feedback.map(({ id, roundId, actor, decision }) => ({ id, roundId, actor, decision })),
        approvedDirectionIds: project.approvedDirectionIds,
        approvedMaterialIds: project.approvedMaterialIds,
        specificationSaved: Boolean(project.specification),
        stateFile: `.design-workbench\\projects\\${project.projectId}\\project.json`,
    };
}

export function summarizeFramework(run) {
    if (run == null) return null;
    const latest = run.cycles.at(-1);
    return {
        id: run.id,
        projectId: run.projectId,
        revision: run.revision,
        projectRevision: run.projectRevision,
        aiTestMode: run.aiTestMode,
        status: run.status,
        reason: run.reason,
        startedAt: run.startedAt,
        updatedAt: run.updatedAt,
        limits: run.limits,
        acceptanceHash: run.acceptanceHash,
        acceptanceSource: run.acceptanceSource,
        inputHash: run.inputHash,
        sourceSpecificationHash: run.sourceSpecificationHash,
        noProgress: run.noProgress,
        bestScore: run.bestScore,
        bestFunctionalFailures: run.bestFunctionalFailures,
        checks: run.checks,
        humanApproval: run.humanApproval,
        cyclesStarted: run.cycles.length,
        cycleHistory: run.cycles.map(({ number, status, result }) => ({
            number, status, score: result?.score,
            functional: result?.functional, visual: result?.visual,
        })),
        latestCycle: latest ? {
            number: latest.number,
            status: latest.status,
            startedAt: latest.startedAt,
            completedAt: latest.completedAt,
            artifactHash: latest.artifactHash,
            binding: latest.binding,
            evidence: latest.evidence,
            judgePacket: latest.judgePacket,
            evaluation: latest.evaluation,
            result: latest.result,
        } : null,
    };
}

export function summarizeState(state) {
    return {
        ...state,
        project: summarizeProject(state.project),
        framework: summarizeFramework(state.framework),
        frameworkProposal: summarizeContractRecord(state.frameworkProposal),
        frameworkContractApproval: summarizeContractRecord(state.frameworkContractApproval),
    };
}

function summarizeContractRecord(record) {
    if (record == null) return null;
    const summary = { ...record };
    delete summary.contract;
    delete summary.scenarios;
    return summary;
}
