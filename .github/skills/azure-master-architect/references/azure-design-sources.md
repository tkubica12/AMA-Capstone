# Azure design grounding

Public Microsoft guidance. Checked 2026-09-11. These are architectural recommendations, not an AMA scoring rubric or proof that a particular feature is available in the chosen subscription.

## A1. Choose deterministic orchestration deliberately

Source: [Application design for AI workloads on Azure](https://learn.microsoft.com/azure/well-architected/ai/application-design), especially "Evaluate the use of orchestration and agents in generative AI solutions." Full article retrieved through Microsoft Learn.

Microsoft recommends orchestrators for predictable workflows, compliance requirements, performance-critical paths, and straightforward coordination. Hybrid designs can retain deterministic control while delegating flexible tasks to agents. It explicitly warns against adding agents when direct model calls suffice: agent layers increase latency and testing complexity.

Apply:

- Keep legal calculation, authorization, reporting-period selection and submission state in deterministic code.
- Use agents where ambiguity pays: document interpretation, supplier follow-up, exception explanation.
- Persist long-running state. Resume after approval without repeating completed work.
- Limit tool capabilities; enforce authorization in code between agents and data.
- Scope caches and persisted context to identity, policy and relevant versions.
- Do not add a multi-agent debate to a calculation that has one prescribed method.

## A2. Prove the complete workflow

Source: [Test and evaluate AI workloads on Azure](https://learn.microsoft.com/azure/well-architected/ai/test). Full article retrieved through Microsoft Learn.

The guidance distinguishes iterative model evaluation from whole-system testing. A golden dataset contains trusted, normally human-validated input/output pairs. Agent testing should cover grounding, tool selection, tool parameters, final output, dependency failures, performance and security. Deterministic orchestration still needs ordinary functional, reliability and performance testing.

Apply:

- Separate deterministic calculation tests, extraction evaluations, workflow integration tests, and user-visible business measures.
- Keep final holdout cases separate from examples used to tune prompts.
- Include missing data, stale versions, duplicate events, authorization failures and dependency timeouts.
- Test supplier/tenant isolation at retrieval and storage boundaries, not only in prompts.
- Measure latency, token use, cost and human intervention alongside output quality.
- A screenshot of successful chat is not end-to-end evidence.

## A3. Human approval is a state transition

Source: [AI agent orchestration patterns](https://learn.microsoft.com/azure/architecture/ai-ml/guide/ai-agent-design-patterns#implementation-considerations), implementation-considerations excerpt retrieved through Microsoft Learn search.

The source distinguishes mandatory approval from optional feedback. Mandatory gates require persisted state so work can resume without replaying previous operations. Approval can be attached to sensitive tool invocations rather than every agent output.

Apply:

- Approval binds approver identity, action, artifact version and scope.
- Changing the artifact invalidates the old approval.
- Retrying a request must not repeat a purchase or submission.
- A model saying "approved" is not an authorization record.

## Technology selection guardrail

Service names in the capstone playbook are candidates, not mandates. Before building, validate current documentation, supported regions, identity/networking constraints, quotas, preview status and approved package-feed availability. Record chosen versions and rejected alternatives. Do not freeze SDK APIs or claim production support from workshop slides or alumni posts.
