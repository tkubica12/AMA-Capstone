import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createWorkbench } from "./core.mjs";
import { FoundryProvider } from "./foundry.mjs";
import { summarizeProject } from "./summary.mjs";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
        project: { type: "string" },
        input: { type: "string" },
        round: { type: "string" },
        retry: { type: "boolean" },
        "acknowledge-unknown": { type: "boolean" },
        summary: { type: "boolean" },
    },
});

function summarize(state) {
    return {
        projectId: state.projectId,
        revision: state.revision,
        phase: state.phase,
        aiTestMode: state.aiTestMode,
        rounds: state.rounds.map((round) => ({
            id: round.id, kind: round.kind, status: round.status, settings: round.settings,
            agentReview: round.agentReview ?? null,
            variants: summarizeProject(state).rounds.find((entry) => entry.id === round.id).variants,
        })),
        feedback: state.feedback.map(({ id, actor, decision, roundId }) => ({ id, actor, decision, roundId })),
        approvedDirectionIds: state.approvedDirectionIds,
        approvedMaterialIds: state.approvedMaterialIds,
    };
}

try {
    const provider = new FoundryProvider({ root });
    const workbench = await createWorkbench({ root, provider });
    const input = values.input ? JSON.parse(await readFile(values.input, "utf8")) : {};
    const command = positionals[0];
    if (positionals.length !== 1) throw new Error("Provide exactly one command.");
    if (!["preflight", "create"].includes(command) && !values.project) throw new Error("--project is required.");
    let result;
    switch (command) {
        case "preflight": result = await provider.preflight(); break;
        case "create": result = await workbench.openProject(input); break;
        case "state": result = await workbench.getState(values.project); break;
        case "plan": result = await workbench.planRound(values.project, input); break;
        case "generate":
            if (!values.round) throw new Error("--round is required.");
            process.stderr.write(`Generating only authorized slots in ${values.project}/${values.round}; paid Foundry calls, no automatic retries.\n`);
            result = await workbench.generateRound(values.project, {
                roundId: values.round,
                retryFailed: Boolean(values.retry),
                acknowledgeUnknown: Boolean(values["acknowledge-unknown"]),
            });
            break;
        case "ai-feedback":
            result = await workbench.recordFeedback(values.project, { ...input, actor: "ai-test" });
            break;
        case "specification": result = await workbench.saveSpecification(values.project, input); break;
        case "configure-review": result = await workbench.configureAgentReview(values.project, input); break;
        case "amend-review-budget": result = await workbench.amendAgentReviewBudget(values.project, input); break;
        case "authorize-material-campaign": result = await workbench.authorizeMaterialCampaign(values.project, input); break;
        case "extend-material-campaign": result = await workbench.extendMaterialCampaign(values.project, input); break;
        case "revise-material-round": result = await workbench.reviseMaterialRound(values.project, input); break;
        case "reassess-material-campaign": result = await workbench.reassessMaterialCampaign(values.project, input); break;
        case "review-packet": result = await workbench.getAgentReviewPacket(values.project, input); break;
        case "record-review": result = await workbench.recordAgentReview(values.project, input); break;
        case "select-best": result = await workbench.selectBestReviewedAttempts(values.project, input); break;
        case "prepare-repairs": result = await workbench.prepareImageRepairs(values.project, input); break;
        case "stop-review": result = await workbench.stopAgentReview(values.project, input); break;
        case "images": {
            const state = await workbench.getState(values.project);
            result = await Promise.all(state.rounds.flatMap((round) => round.variants).filter((image) => image.imagePath).map(async (image) => ({
                id: image.id, title: image.title, path: await workbench.resolveImage(values.project, image.id),
            })));
            break;
        }
        default: throw new Error("Commands: preflight, create, state, plan, generate, configure-review, amend-review-budget, authorize-material-campaign, extend-material-campaign, revise-material-round, reassess-material-campaign, review-packet, record-review, select-best, prepare-repairs, stop-review, ai-feedback, specification, images.");
    }
    process.stdout.write(`${JSON.stringify(values.summary && result.rounds ? summarize(result) : result, null, 2)}\n`);
} catch (error) {
    process.stderr.write(`${error.code ?? "workbench_error"}: ${error.message}\n`);
    process.exitCode = 1;
}
