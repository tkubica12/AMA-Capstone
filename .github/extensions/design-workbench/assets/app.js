const $ = (id) => document.getElementById(id);
let snapshot;
let currentRoundId;
let dirty = false;
let busy = false;
let revisionAtEdit;
let approvalKey;
let contractKey;
let campaignApprovalKey;

function message(text, error = false) {
    $("message").textContent = text;
    $("message").classList.toggle("error", error);
    $("message").hidden = !text;
}

async function api(route, body) {
    const response = await fetch(`api/${route}`, body === undefined ? {} : {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? `Request failed (${response.status}).`);
    return result;
}

async function perform(operation) {
    if (busy) return message("Another workbench action is in progress. Please wait for it to finish.");
    busy = true;
    try {
        await operation();
    } catch (error) {
        message(error.message, true);
    } finally {
        busy = false;
    }
}

function edited() {
    if (!dirty) revisionAtEdit = snapshot.project.revision;
    dirty = true;
}

function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
}

function selectedImages() {
    return [...document.querySelectorAll(".card")].filter((card) => card.querySelector("[data-field=selected]").checked).map((card) => card.dataset.imageId);
}

function showImages(variants) {
    $("viewer-title").textContent = variants.length === 1 ? variants[0].title : "Side-by-side comparison";
    $("viewer-images").replaceChildren(...variants.map((variant) => {
        const figure = node("figure");
        const image = node("img");
        image.src = variant.attemptId
            ? `api/attempt/${encodeURIComponent(variant.id)}/${encodeURIComponent(variant.attemptId)}`
            : `api/image/${encodeURIComponent(variant.id)}`;
        image.alt = variant.title;
        figure.append(node("figcaption", variant.title), image);
        return figure;
    }));
    $("viewer").showModal();
}

function makeCard(variant, index, rating, readOnly) {
    const card = node("article", undefined, "card");
    card.dataset.imageId = variant.id;
    card.classList.toggle("selected", Boolean(rating.selected));
    if (variant.imagePath) {
        const button = node("button", undefined, "image-button");
        button.setAttribute("aria-label", `Enlarge ${variant.title}`);
        const image = node("img");
        image.src = `api/image/${encodeURIComponent(variant.id)}`;
        image.alt = variant.title;
        image.loading = "lazy";
        button.append(image);
        button.addEventListener("click", () => showImages([variant]));
        card.append(button);
    } else {
        const placeholder = node("div", undefined, "placeholder");
        placeholder.append(node("strong", `0${index + 1}`), node("span", variant.status));
        if (variant.error) placeholder.append(node("p", typeof variant.error === "string" ? variant.error : JSON.stringify(variant.error)));
        card.append(placeholder);
    }
    const body = node("div", undefined, "card-body");
    const heading = node("div", undefined, "card-heading");
    heading.append(node("span", `0${index + 1}`, "number"), node("h3", variant.title));
    const ratingRow = node("div", undefined, "rating");
    const scoreLabel = node("label", "Score / 10");
    const score = node("input");
    score.type = "number";
    score.min = "1";
    score.max = "10";
    score.step = "1";
    score.dataset.field = "score";
    score.value = rating.score ?? "";
    score.setAttribute("aria-label", `${variant.title} score`);
    score.disabled = readOnly;
    scoreLabel.append(score);
    const pickLabel = node("label", undefined, "pick");
    const pick = node("input");
    pick.type = "checkbox";
    pick.dataset.field = "selected";
    pick.checked = Boolean(rating.selected);
    pick.setAttribute("aria-label", `Select ${variant.title} as reference`);
    pickLabel.append(pick, node("span", "Use as reference"));
    ratingRow.append(scoreLabel, pickLabel);
    body.append(heading, ratingRow);
    for (const [field, title] of [["likes", "What works"], ["dislikes", "What to change"]]) {
        const label = node("label", title);
        const input = node("textarea");
        input.dataset.field = field;
        input.rows = 2;
        input.maxLength = 6000;
        input.value = rating[field] ?? "";
        input.setAttribute("aria-label", `${variant.title}: ${title}`);
        input.disabled = readOnly;
        label.append(input);
        body.append(label);
    }
    const details = node("details");
    details.append(node("summary", "Generation prompt & lineage"), node("p", variant.prompt), node("p", `Reference images: ${(variant.referenceIds ?? []).join(", ") || "none - independent exploration"}`));
    body.append(details);
    if (variant.reviewStatus) {
        body.append(node("p", `Agent check: ${variant.reviewStatus}${variant.reviewReason ? ` (${variant.reviewReason})` : ""}. Paid attempts: ${variant.attempts?.length ?? 0}.`, "agent-result"));
        const attempt = variant.attempts?.find((item) => item.id === variant.successfulAttemptId);
        if (variant.presentation?.selection === "best-reviewed") {
            body.append(node("p", `Showing best reviewed attempt ${attempt?.number}: ${variant.presentation.passedChecks}/${variant.presentation.totalChecks} checks passed. Your rating applies to this image; remaining defects are not approval.`, "presentation-result"));
        }
        const review = variant.agentReviews?.findLast((item) => item.attemptId === variant.successfulAttemptId
            && item.imageHash === variant.sha256) ?? variant.agentReviews?.at(-1);
        if (review) {
            const findings = node("details");
            const current = Boolean(review.attemptId && review.imageHash
                && review.attemptId === variant.successfulAttemptId && review.imageHash === variant.sha256);
            findings.append(node("summary", current
                ? "Current agent findings & evidence (not your ratings)"
                : "Previous attempt findings - not a review of this image"), node("pre", JSON.stringify(review, null, 2)));
            body.append(findings);
        }
        const history = node("details");
        history.append(node("summary", "Saved image attempts"));
        for (const attempt of variant.attempts ?? []) {
            if (attempt.status !== "succeeded") {
                history.append(node("p", `Attempt ${attempt.number}: ${attempt.status}${attempt.error?.message ? ` - ${attempt.error.message}` : ""}`));
                continue;
            }
            const button = node("button", `Inspect attempt ${attempt.number}`, "secondary");
            button.type = "button";
            button.addEventListener("click", () => showImages([{ ...variant, attemptId: attempt.id }]));
            history.append(button);
        }
        body.append(history);
    }
    card.append(body);
    card.addEventListener("input", (event) => {
        card.classList.toggle("selected", pick.checked);
        if (!readOnly || event.target !== pick) edited();
    });
    return card;
}

function updateApprovalButton() {
    const checks = [...document.querySelectorAll("[data-human-scenario]")];
    $("approve-framework").disabled = !checks.length || checks.some((check) => !check.checked) || !$("hands-on-confirmed").checked;
}

function renderApproval(project, run) {
    const eligible = !project.aiTestMode && run?.status === "AWAITING_HUMAN_APPROVAL";
    $("human-approval").hidden = !eligible;
    const key = eligible ? `${run.revision}:${run.acceptanceHash}:${run.cycles.at(-1)?.artifactHash}` : null;
    if (key !== approvalKey) {
        approvalKey = key;
        $("hands-on-confirmed").checked = false;
        $("human-scenarios").replaceChildren(node("legend", "Scenarios I have personally verified"));
        if (eligible) {
            for (const scenario of run.contract.humanScenarios) {
                const label = node("label", undefined, "approval-check");
                const check = node("input");
                check.type = "checkbox";
                check.dataset.humanScenario = scenario.id;
                check.addEventListener("change", updateApprovalButton);
                label.append(check, node("span", `${scenario.id}: ${scenario.description ?? scenario.label ?? scenario.id}`));
                $("human-scenarios").append(label);
            }
            $("approval-version").textContent = `Build ${run.cycles.at(-1).artifactHash.slice(0, 12)} | project revision ${run.projectRevision} | frozen contract ${run.acceptanceHash.slice(0, 12)}`;
        }
        updateApprovalButton();
    }
}

function updateContractButton() {
    $("approve-contract").disabled = !$("calibration-confirmed").checked || !$("guards-confirmed").checked;
}

function renderContract(project, proposal, approved) {
    $("contract-review").hidden = !proposal;
    const key = proposal ? `${proposal.sha256}:${approved?.status ?? "DRAFT"}:${project.aiTestMode}` : null;
    if (key === contractKey) return;
    contractKey = key;
    $("calibration-confirmed").checked = false;
    $("guards-confirmed").checked = false;
    updateContractButton();
    if (!proposal) return;
    $("contract-status").textContent = approved
        ? `Checks approved by ${approved.approval.actor}; final software acceptance is still separate.`
        : `DRAFT - not yet approved. ${project.aiTestMode ? "This is an AI-only pilot." : "Review the examples and complete both confirmations below."}`;
    $("contract-approval-controls").hidden = project.aiTestMode || Boolean(approved);
    $("contract-rubric").textContent = JSON.stringify({ contract: proposal.contract, scenarios: proposal.scenarios }, null, 2);
    $("contract-images").replaceChildren(...proposal.contract.visual.calibration.examples.map((example) => {
        const variant = project.rounds.flatMap((round) => round.variants).find((image) => image.id === example.id);
        const figure = node("figure");
        if (variant) {
            const button = node("button", undefined, "image-button");
            button.setAttribute("aria-label", `Inspect calibration: ${variant.title}`);
            const image = node("img");
            image.src = `api/image/${encodeURIComponent(variant.id)}`;
            image.alt = variant.title;
            image.loading = "lazy";
            button.append(image);
            button.addEventListener("click", () => showImages([variant]));
            figure.append(button);
        }
        figure.append(node("figcaption", `${variant?.title ?? example.id}: ${example.score}/100`), node("p", example.reason));
        return figure;
    }));
}

function renderMaterialOverview(project, overview) {
    const campaign = project.materialCampaign;
    $("material-overview").hidden = !campaign;
    if (!campaign) return;
    const variants = project.rounds.filter((round) => round.campaignId === campaign.id).flatMap((round) => round.variants);
    const rounds = project.rounds.filter((round) => round.campaignId === campaign.id);
    const complete = variants.length === campaign.scenarios.length
        && new Set(variants.map((variant) => variant.scenarioId)).size === campaign.scenarios.length
        && campaign.scenarios.every((scenario) => variants.some((variant) => variant.scenarioId === scenario.scenarioId))
        && rounds.every((round) => round.status === "complete"
            && (!round.agentReview || ["passed", "capped"].includes(round.agentReview.status))
            && !project.feedbackDrafts?.[round.id] && !project.feedback.some((item) => item.roundId === round.id))
        && variants.every((variant) => variant.status === "succeeded" && variant.imagePath);
    $("campaign-approval").hidden = project.aiTestMode || project.phase !== "materials" || !complete;
    const key = `${project.projectId}:${campaign.id}:${project.revision}:${complete}`;
    if (campaignApprovalKey !== key) {
        campaignApprovalKey = key;
        $("materials-confirmed").checked = false;
        $("approve-materials").disabled = true;
    }
    $("approve-materials").textContent = `Approve all ${campaign.scenarios.length} material references`;
    const ready = overview.filter((entry) => entry.bestReviewed || variants.find((variant) => variant.id === entry.imageId)?.imagePath).length;
    $("material-overview-title").textContent = campaign.title;
    $("material-overview-status").textContent = `${ready} / ${campaign.scenarios.length} screens saved | ${campaign.maxAttemptsPerVariant} total paid attempts per scenario, including earlier attempts | ${campaign.noProgressLimit} consecutive no-progress repairs`;
    $("material-overview-images").replaceChildren(...campaign.scenarios.map((scenario) => {
        const variant = variants.find((entry) => entry.scenarioId === scenario.scenarioId);
        const best = overview.find((entry) => entry.scenarioId === scenario.scenarioId)?.bestReviewed;
        const card = node("article", undefined, "overview-card");
        card.dataset.scenarioId = scenario.scenarioId;
        card.append(node("h3", `${String(scenario.number).padStart(2, "0")} - ${scenario.title}`));
        if (best || variant?.imagePath) {
            const button = node("button", undefined, "image-button");
            button.setAttribute("aria-label", `Inspect screen ${scenario.number}: ${scenario.title}`);
            const image = node("img");
            image.src = best
                ? `api/attempt/${encodeURIComponent(variant.id)}/${encodeURIComponent(best.attemptId)}`
                : `api/image/${encodeURIComponent(variant.id)}`;
            image.alt = scenario.title;
            image.loading = "lazy";
            button.append(image);
            button.addEventListener("click", () => showImages([{ ...variant, attemptId: best?.attemptId }]));
            card.append(button);
            card.append(node("p", `${variant.reviewStatus ?? variant.status} | attempts ${variant.attempts.length} / ${campaign.maxAttemptsPerVariant}${best ? ` | best reviewed ${best.passedChecks}/${best.totalChecks}` : ""}`));
            const history = node("details");
            history.append(node("summary", "Attempt and critique history"));
            for (const attempt of variant.attempts) {
                const reports = variant.agentReviews?.filter((entry) => entry.attemptId === attempt.id && entry.imageHash === attempt.sha256) ?? [];
                const review = reports.findLast((entry) => !variant.reviewScopeId || entry.scopeId === variant.reviewScopeId);
                history.append(node("p", `Attempt ${attempt.number}: ${attempt.status}${review ? ` | ${review.verdict} | progress: ${review.improved} | stagnation: ${review.noProgress}` : variant.reviewScopeId ? " | not reviewed in current scope" : " | not reviewed"}`));
                if (attempt.status === "succeeded") {
                    const inspect = node("button", `Inspect screen ${scenario.number}, attempt ${attempt.number}`, "secondary");
                    inspect.addEventListener("click", () => showImages([{ ...variant, attemptId: attempt.id }]));
                    history.append(inspect);
                }
                if (reports.length) history.append(node("pre", JSON.stringify(reports, null, 2)));
            }
            card.append(history);
        } else {
            card.append(node("p", variant?.status ?? "Not generated"));
        }
        const purpose = node("details");
        purpose.append(node("summary", "Purpose, composition and executive decision"), node("p", scenario.purpose),
            node("p", scenario.composition), node("p", scenario.executiveDecisions));
        card.append(purpose);
        return card;
    }));
}

function render(data) {
    snapshot = data;
    const project = data.project;
    const rounds = project.rounds;
    renderMaterialOverview(project, data.materialOverview ?? []);
    if (!rounds.some((round) => round.id === currentRoundId)) currentRoundId = rounds.at(-1)?.id;
    const round = rounds.find((entry) => entry.id === currentRoundId);
    const feedback = project.feedback.find((entry) => entry.roundId === round?.id);
    const draft = project.feedbackDrafts?.[round?.id];
    const reviewFinished = !round?.agentReview || ["passed", "capped", "blocked", "cancelled"].includes(round.agentReview.status);
    const canReview = round && round.variants.every((variant) => variant.imagePath) && reviewFinished && !feedback && round.id === rounds.at(-1).id;
    $("title").textContent = project.title;
    $("brief").textContent = project.brief;
    $("mode").textContent = project.aiTestMode ? "AI PILOT - NOT HUMAN APPROVAL" : "HUMAN-DIRECTED PROJECT";
    $("location").textContent = data.projectPath;
    for (const stage of document.querySelectorAll(".stages li")) stage.classList.toggle("active", stage.dataset.phase === project.phase);
    $("round").replaceChildren(...rounds.map((entry, index) => {
        const option = node("option", `${index + 1} - ${entry.kind} - ${entry.status}`);
        option.value = entry.id;
        return option;
    }));
    $("round").value = currentRoundId ?? "";
    const settings = round?.settings ?? data.settings;
    $("settings").textContent = settings ? `${settings.model ?? settings.deployment} | ${settings.size} | quality: ${settings.quality} | Entra authentication | full-resolution PNG` : "";
    const count = round?.variants.filter((variant) => variant.imagePath).length ?? 0;
    const running = data.activity.some((job) => job.roundId === currentRoundId && job.status === "running") || round?.variants.some((variant) => variant.status === "generating");
    $("progress").textContent = round ? `${count} / 5 images saved${running ? " - generating" : ""}` : "Waiting for five directions from the agent";
    $("rationale").textContent = round?.rationale ?? "Your brief becomes five distinct visual directions. Scores and written feedback guide the next round.";
    const stopped = round?.agentReview && reviewFinished;
    $("generate").hidden = !round || running || stopped || count === 5 || !round.variants.some((variant) => variant.status === "pending" && variant.reviewStatus !== "capped");
    $("retry").hidden = !round || running || stopped || !round.variants.some((variant) => /failed|unknown|interrupted/.test(variant.status) && variant.reviewStatus !== "capped");
    $("agent-review-panel").hidden = !round?.agentReview;
    $("agent-review-status").textContent = round?.agentReview
        ? `${round.agentReview.status} | at most ${round.agentReview.maxAttemptsPerVariant} paid attempts per variant (including retries) | stop after ${round.agentReview.noProgressLimit} reviewed repairs without progress${round.agentReview.reason ? ` | ${round.agentReview.reason}` : ""}`
        : "";
    $("agent-review-policy").textContent = round?.agentReview ? JSON.stringify(round.agentReview, null, 2) : "";
    $("stop-review").hidden = !round?.agentReview || reviewFinished || running || Boolean(feedback) || round.id !== rounds.at(-1).id;
    $("feedback-panel").hidden = !canReview;
    $("overall").value = feedback?.overall ?? draft?.overall ?? "";
    const ratings = feedback?.ratings ?? draft?.ratings ?? [];
    $("gallery").replaceChildren(...(round?.variants ?? []).map((variant, index) => makeCard(variant, index, ratings.find((rating) => rating.imageId === variant.id) ?? {}, !canReview)));
    $("approve").textContent = round?.kind === "materials" ? "Approve selected materials & prepare handoff" : "Approve direction & develop views";
    $("history").hidden = !feedback;
    if (feedback) {
        $("history").replaceChildren(node("h2", `Recorded ${feedback.actor === "ai-test" ? "AI pilot" : "human"} feedback`), node("p", `Decision: ${feedback.decision}`), node("p", feedback.overall || "No overall comment."));
    }
    $("handoff").hidden = project.phase !== "handoff";
    $("framework-state").textContent = data.framework ? JSON.stringify({
        status: data.framework.status, reason: data.framework.reason,
        cycles: data.framework.cycles.length, noProgress: data.framework.noProgress,
        bestScore: data.framework.bestScore, limits: data.framework.limits,
    }, null, 2) : "Not started. Default limits: 25 repair cycles / 6 hours / 3 consecutive no-progress cycles. Final human approval required.";
    $("framework-details-panel").hidden = !data.framework;
    $("framework-details").textContent = data.framework ? JSON.stringify(data.framework, null, 2) : "";
    $("build").hidden = ["DONE", "AWAITING_HUMAN_APPROVAL"].includes(data.framework?.status);
    $("build").textContent = data.framework ? "Continue framework loop" : "Start framework loop";
    renderContract(project, data.frameworkProposal, data.frameworkContractApproval);
    renderApproval(project, data.framework);
    if (data.notification?.status === "unknown") message(data.notification.error, true);
    if (data.notification?.status === "sending") message("Feedback is saved; agent notification is pending. If the connection was interrupted, continue in chat rather than resubmitting.");
}

function collectFeedback() {
    return {
        expectedRevision: dirty ? revisionAtEdit : snapshot.project.revision,
        roundId: currentRoundId,
        ratings: [...document.querySelectorAll(".card")].map((card) => ({
            imageId: card.dataset.imageId,
            score: card.querySelector("[data-field=score]").value === "" ? null : Number(card.querySelector("[data-field=score]").value),
            likes: card.querySelector("[data-field=likes]").value,
            dislikes: card.querySelector("[data-field=dislikes]").value,
            selected: card.querySelector("[data-field=selected]").checked,
        })),
        overall: $("overall").value,
    };
}

async function submit(decision) {
    const input = collectFeedback();
    if (input.ratings.some((rating) => !Number.isInteger(rating.score) || rating.score < 1 || rating.score > 10)) throw new Error("Give each of the five images a whole-number score from 1 to 10.");
    if (decision !== "iterate" && !input.ratings.some((rating) => rating.selected)) throw new Error("Select at least one reference image before approving.");
    const data = await api("feedback", { ...input, decision });
    dirty = false;
    render(data);
    if (data.notification?.status !== "unknown") message("Feedback saved. The agent has been asked to continue.");
}

$("overall").addEventListener("input", edited);
$("round").addEventListener("change", () => {
    if (dirty && !confirm("Leave unsaved feedback? Use Save feedback draft to keep it.")) {
        $("round").value = currentRoundId;
        return;
    }
    dirty = false;
    currentRoundId = $("round").value;
    render(snapshot);
});
$("compare").addEventListener("click", () => {
    const ids = selectedImages();
    const variants = snapshot.project.rounds.flatMap((round) => round.variants).filter((variant) => ids.includes(variant.id) && variant.imagePath);
    if (!variants.length) return message("Select images using Use as reference, then compare.");
    showImages(variants);
});
$("close-viewer").addEventListener("click", () => $("viewer").close());
$("preflight").addEventListener("click", () => perform(async () => {
    message("Checking the configured deployment and Entra session...");
    message(JSON.stringify(await api("preflight", {}), null, 2));
}));
$("refresh-state").addEventListener("click", () => perform(async () => {
    if (dirty && !confirm("Reload the saved project and discard unsaved edits? Copy any comments you need to keep first.")) return;
    const data = await api("state");
    dirty = false;
    render(data);
    message("Loaded the latest saved project revision.");
}));
$("generate").addEventListener("click", () => perform(async () => {
    await api("generate", { roundId: currentRoundId });
    message("Batch started. Each finished image is saved immediately.");
    await refresh();
}));
$("retry").addEventListener("click", () => perform(async () => {
    if (!confirm("Retry only unsuccessful images? An interrupted request may have been billed without a saved response. This explicitly authorizes new paid requests for those images.")) return;
    await api("generate", { roundId: currentRoundId, retryFailed: true, acknowledgeUnknown: true });
    message("Explicit retry started. Previously saved images will not be regenerated.");
}));
$("stop-review").addEventListener("click", () => perform(async () => {
    if (!confirm("Stop the optional agent review? Remaining defects will stay visible; this does not approve the images or reset the attempt budget.")) return;
    const data = await api("stop-review", { expectedRevision: snapshot.project.revision, roundId: currentRoundId, reason: "User stopped agent review from the canvas." });
    render(data);
    message("Agent review stopped. Its remaining findings and saved attempts were preserved.");
}));
$("iterate").addEventListener("click", () => perform(() => submit("iterate")));
$("approve").addEventListener("click", () => perform(() => submit(snapshot.project.rounds.find((round) => round.id === currentRoundId).kind === "materials" ? "approve-materials" : "approve-direction")));
$("materials-confirmed").addEventListener("change", () => {
    $("approve-materials").disabled = !$("materials-confirmed").checked;
});
$("approve-materials").addEventListener("click", () => perform(async () => {
    if (!$("materials-confirmed").checked) throw new Error("Review and confirm the complete material reference set first.");
    if (dirty) throw new Error("Save your unsaved feedback before approving; your comments must not be discarded.");
    const project = snapshot.project;
    const variants = project.rounds.filter((round) => round.campaignId === project.materialCampaign.id).flatMap((round) => round.variants);
    const reviewedImages = project.materialCampaign.scenarios.map((scenario) => {
        const variant = variants.find((image) => image.scenarioId === scenario.scenarioId);
        return { scenarioId: scenario.scenarioId, imageId: variant.id,
            attemptId: variant.successfulAttemptId, imageHash: variant.sha256 };
    });
    const data = await api("approve-materials", {
        expectedRevision: project.revision, campaignId: project.materialCampaign.id,
        reviewedImages, materialsConfirmed: true,
    });
    render(data);
    if (data.notification?.status !== "unknown") message("Complete reference set approved without numeric ratings. Framework contract review is next.");
}));
$("save-draft").addEventListener("click", () => perform(async () => {
    const data = await api("draft", collectFeedback());
    dirty = false;
    render(data);
    message("Feedback draft saved to this project's local files.");
}));
$("resume").addEventListener("click", () => perform(async () => {
    const result = await api("resume", {});
    message(result.error ?? "The agent has been asked to continue from the saved state.", Boolean(result.error));
}));
$("build").addEventListener("click", () => perform(async () => {
    const result = await api("start-framework", {});
    message(result.error ?? "Framework implementation requested. The saved acceptance contract and run limits apply.", Boolean(result.error));
}));
$("hands-on-confirmed").addEventListener("change", updateApprovalButton);
$("calibration-confirmed").addEventListener("change", updateContractButton);
$("guards-confirmed").addEventListener("change", updateContractButton);
$("approve-contract").addEventListener("click", () => perform(async () => {
    if (!$("calibration-confirmed").checked || !$("guards-confirmed").checked) throw new Error("Review both the calibration examples and required checks first.");
    const proposal = snapshot.frameworkProposal;
    const data = await api("approve-contract", {
        proposalId: proposal.proposalId,
        expectedProposalHash: proposal.sha256,
        expectedSourceSpecificationHash: proposal.sourceSpecificationHash,
        calibrationConfirmed: true,
        guardsConfirmed: true,
    });
    render(data);
    if (data.notification?.status !== "unknown") message("Framework checks approved. The agent has been asked to build and verify against this contract.");
}));
$("approve-framework").addEventListener("click", () => perform(async () => {
    const run = snapshot.framework;
    const checks = [...document.querySelectorAll("[data-human-scenario]")];
    if (!run || !checks.length || checks.some((check) => !check.checked) || !$("hands-on-confirmed").checked) {
        throw new Error("Personally verify every scenario and confirm your hands-on review before approving.");
    }
    const data = await api("approve-framework", {
        expectedRevision: run.revision,
        expectedProjectRevision: run.projectRevision,
        expectedArtifactHash: run.cycles.at(-1).artifactHash,
        expectedAcceptanceHash: run.acceptanceHash,
        handsOnConfirmed: true,
        handsOnScenarios: checks.map((check) => check.dataset.humanScenario),
    });
    render(data);
    message("Your hands-on approval has been recorded for this verified framework artifact.");
}));
$("new-project").addEventListener("click", () => $("create-dialog").showModal());
$("cancel-create").addEventListener("click", () => $("create-dialog").close());
$("project-title").addEventListener("input", () => {
    if (!$("project-id").dataset.edited) $("project-id").value = $("project-title").value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 64);
});
$("project-id").addEventListener("input", () => { $("project-id").dataset.edited = "true"; });
$("create-form").addEventListener("submit", (event) => {
    event.preventDefault();
    perform(async () => {
        if (dirty && !confirm("Leave unsaved feedback in this project?")) return;
        const data = await api("create", { projectId: $("project-id").value, title: $("project-title").value, brief: $("project-brief").value });
        $("create-dialog").close();
        message(data.notification?.error ?? `Project "${data.createdProjectId}" saved. The agent will open its own canvas and prepare five directions. This panel keeps the current project.`, data.notification?.status === "unknown");
    });
});

async function refresh() {
    const data = await api("state");
    if (dirty) {
        if (data.project.revision !== revisionAtEdit) message("This project changed while you were editing. Your text is still here; save/submit will reject a stale revision rather than overwrite newer feedback.", true);
        return;
    }
    if (!snapshot || data.project.revision !== snapshot.project.revision || JSON.stringify(data.activity) !== JSON.stringify(snapshot.activity) || JSON.stringify(data.framework) !== JSON.stringify(snapshot.framework) || JSON.stringify(data.frameworkProposal) !== JSON.stringify(snapshot.frameworkProposal) || JSON.stringify(data.frameworkContractApproval) !== JSON.stringify(snapshot.frameworkContractApproval)) {
        const followedLatest = !snapshot || currentRoundId === snapshot.project.rounds.at(-1)?.id;
        if (followedLatest) currentRoundId = data.project.rounds.at(-1)?.id;
        render(data);
    }
}
window.addEventListener("beforeunload", (event) => { if (dirty) { event.preventDefault(); event.returnValue = ""; } });
await perform(refresh);
setInterval(() => { if (!busy) perform(refresh); }, 2500);
