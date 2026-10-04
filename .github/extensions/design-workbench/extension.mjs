import { fileURLToPath } from "node:url";
import { joinSession, createCanvas, CanvasError } from "@github/copilot-sdk/extension";
import { createWorkbench } from "./core.mjs";
import { FoundryProvider } from "./foundry.mjs";
import { createController, startCanvasServer } from "./server.mjs";
import { openSchema, planSchema, generationSchema, feedbackSchema, specificationSchema, frameworkProposalSchema, contractApprovalSchema } from "./schemas.mjs";
import { configureAgentReviewSchema, amendAgentReviewBudgetSchema, materialCampaignSchema, extendMaterialCampaignSchema, reviseMaterialRoundSchema, campaignReassessmentSchema, agentReviewPacketSchema, agentReportSchema, imageRepairsSchema, stopAgentReviewSchema, selectBestReviewedAttemptsSchema } from "./schemas.mjs";
import { summarizeProject, summarizeState } from "./summary.mjs";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const provider = new FoundryProvider({ root });
const workbench = await createWorkbench({ root, provider });
const panels = new Map();
let session;
const controller = createController({
    workbench, provider, root,
    notify: (message) => session.send(message),
    log: (message) => session.log(message, { level: "error" }),
});

function action(name, description, inputSchema, handler) {
    return {
        name, description, inputSchema,
        handler: async (context) => {
            const panel = panels.get(context.instanceId);
            if (!panel) throw new CanvasError("panel_missing", "Open the project canvas first.");
            try {
                return await handler(panel.projectId, context.input ?? {});
            } catch (error) {
                throw new CanvasError(error.code ?? "workbench_error", error.message);
            }
        },
    };
}

session = await joinSession({
    canvases: [createCanvas({
        id: "design-workbench",
        displayName: "Design workbench",
        description: "Explore five image directions, collect ratings, approve reference materials, and track an evidence-based 3D framework loop.",
        inputSchema: openSchema,
        actions: [
            action("get_state", "Read durable project, image progress, feedback, and framework status. Defaults to a compact summary; detail=full includes all prompts and history.", { type: "object", properties: { detail: { enum: ["summary", "full"] } }, additionalProperties: false }, async (projectId, input) => {
                const state = await controller.state(projectId);
                return input.detail === "full" ? state : summarizeState(state);
            }),
            action("preflight", "Check configured Foundry deployment and existing Entra authentication without generating images.", undefined, () => provider.preflight()),
            action("plan_round", "Save exactly five deliberate variants with feedback rationale and optional reference-image IDs; no paid calls.", planSchema, async (projectId, input) => summarizeProject(await workbench.planRound(projectId, input))),
            action("generate_round", "Start the planned five-image batch using Foundry. Paid calls; requires user request or an authorized AI pilot. Returns immediately; read state for progress.", generationSchema, (projectId, input) => controller.generate(projectId, input)),
            action("configure_agent_review", "Opt in the current unreviewed round to generic evidence-based agent review. Freezes criteria and limits; no paid calls or human ratings.", configureAgentReviewSchema, async (projectId, input) => summarizeProject(await workbench.configureAgentReview(projectId, input))),
            action("amend_agent_review_budget", "Record an explicit user-authorized limit increase, preserving criteria, counts and evidence. Reopens only eligible capped images before human editing; no paid calls.", amendAgentReviewBudgetSchema, async (projectId, input) => summarizeProject(await workbench.amendAgentReviewBudget(projectId, input))),
            action("authorize_material_campaign", "Save explicit authorization and numbered scenario coverage for multiple five-screen material batches, including existing attempts. Does not submit ratings or approve materials.", materialCampaignSchema, async (projectId, input) => summarizeProject(await workbench.authorizeMaterialCampaign(projectId, input))),
            action("extend_material_campaign", "Append explicitly authorized five-screen batches and canonical scenarios after existing coverage settles. Versions the scope without changing old snapshots, images, budgets, findings or human approvals.", extendMaterialCampaignSchema, async (projectId, input) => summarizeProject(await workbench.extendMaterialCampaign(projectId, input))),
            action("revise_material_round", "Apply an explicitly user-requested redesign to the current terminal five-screen campaign batch. Version requirements and review scope; retain all attempts, lifetime caps, stagnation counters and old findings. Never use this to continue a stalled unchanged repair loop.", reviseMaterialRoundSchema, async (projectId, input) => summarizeProject(await workbench.reviseMaterialRound(projectId, input))),
            action("reassess_material_campaign", "Apply fresh independent business-scope findings once to existing campaign references. Preserves criteria, old reports, paid counts and stagnation counters; never human approval.", campaignReassessmentSchema, async (projectId, input) => summarizeProject(await workbench.reassessMaterialCampaign(projectId, input))),
            action("get_agent_review_packet", "Get verified current image files, exact attempt/hash identities, criteria and optional evidence for independent inspection, without generation prompts or prior scores.", agentReviewPacketSchema, (projectId, input) => workbench.getAgentReviewPacket(projectId, input)),
            action("record_agent_review", "Persist agent-only pass/fail/blocked findings for inspected attempts. Optional image, document and web citations; never human scores or approval.", agentReportSchema, async (projectId, input) => summarizeProject(await workbench.recordAgentReview(projectId, input))),
            action("select_best_reviewed_attempts", "Present each variant's saved attempt with the most passing checks after review ends, before human feedback. Keeps all attempts, findings, caps and counters.", selectBestReviewedAttemptsSchema, async (projectId, input) => summarizeProject(await workbench.selectBestReviewedAttempts(projectId, input))),
            action("prepare_image_repairs", "Save revised prompts for failed, uncapped variants only. Preserves originals and references, invalidates old findings, makes no paid calls. Then generate_round executes pending repairs.", imageRepairsSchema, async (projectId, input) => summarizeProject(await workbench.prepareImageRepairs(projectId, input))),
            action("stop_agent_review", "Stop an active review without reporting a pass or resetting limits; retain all evidence and restore previous saved images for queued repairs.", stopAgentReviewSchema, async (projectId, input) => summarizeProject(await workbench.stopAgentReview(projectId, input))),
            action("save_specification", "Save approved visual language, canonical scene, camera/interaction scenarios, and acceptance contract before generating consistent materials.", specificationSchema, async (projectId, input) => summarizeProject(await workbench.saveSpecification(projectId, input))),
            action("submit_ai_test_feedback", "Submit explicitly AI-authored test ratings. Only works in a project created with aiTestMode=true; cannot create human approval.", feedbackSchema, async (projectId, input) => summarizeProject((await controller.feedback(projectId, input, "ai-test")).project)),
            action("propose_framework_contract", "Present calibrated scoring, required checks and executable scenarios for explicit review in the canvas. A draft is not permission to run. Calibration IDs/hashes must match this project's saved images.", frameworkProposalSchema, (projectId, input) => controller.proposeFramework(projectId, input)),
            action("approve_ai_test_contract", "Approve reviewed calibration and guards ONLY for an explicitly authorized AI-test project; never human approval or final framework acceptance.", contractApprovalSchema, async (projectId, input) => {
                const result = await controller.approveFrameworkContract(projectId, input, "ai-test");
                return { projectId, contractApproval: result.frameworkContractApproval?.approval, status: result.frameworkContractApproval?.status };
            }),
        ],
        open: async (context) => {
            try {
                const project = await workbench.openProject(context.input);
                let panel = panels.get(context.instanceId);
                if (panel && panel.projectId !== project.projectId) {
                    throw new CanvasError("panel_identity_conflict", "Use a new panel instance to open a different project.");
                }
                if (!panel) {
                    panel = { projectId: project.projectId };
                    panel.connection = await startCanvasServer({ panel, workbench, provider, controller });
                    panels.set(context.instanceId, panel);
                }
                return { title: project.title, url: panel.connection.url, status: project.phase };
            } catch (error) {
                throw new CanvasError(error.code ?? "workbench_error", error.message);
            }
        },
        onClose: async (context) => {
            const panel = panels.get(context.instanceId);
            if (panel) {
                panels.delete(context.instanceId);
                await panel.connection.close();
            }
        },
    })],
});
