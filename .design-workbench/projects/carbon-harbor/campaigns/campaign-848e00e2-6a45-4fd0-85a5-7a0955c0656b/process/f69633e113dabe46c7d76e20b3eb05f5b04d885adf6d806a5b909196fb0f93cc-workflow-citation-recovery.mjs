async function carbonHarborReferences(ctx) {
 const c=await import('file:///C:/Users/tokubica/.copilot/session-state/8732db78-731a-4321-94fd-3dee64537b69/files/carbon-harbor-campaign.mjs');
 const recovery=await import('file:///C:/Users/tokubica/.copilot/session-state/8732db78-731a-4321-94fd-3dee64537b69/files/carbon-harbor-campaign-recovery.mjs');
 const {default:assert}=await import('node:assert/strict');
 const {agentReportSchema}=await import('file:///D:/AMA-Capstone/.github/extensions/design-workbench/schemas.mjs');
 assert.equal(ctx.runId,'23a33c68-1536-44e2-928e-d771c6d80c70','This definition recovers only the original authorized run.');
 const reviewSchema=structuredClone(agentReportSchema.properties.reviews.items); reviewSchema.required.push('evidence');
 const schema={type:'object',required:['review','businessAssessment','repairRecommendations'],properties:{review:reviewSchema,businessAssessment:{type:'string'},repairRecommendations:{type:'array',items:{type:'string'}}}};
 const checkStop=()=>{if(ctx.signal.aborted) throw new Error('Campaign cancelled; preserve completed evidence and do not start another paid request.');};
 const promptFor=(job)=>'You are a fresh independent read-only multimodal critic for the Carbon Harbor Azure Master Architect capstone. Do not delegate or spawn agents. Read ONLY the supplied blind packet and its listed score-free-canon and business-purpose documents, then use the actual view image tool on ALL TEN derivative images in that packet: candidate native overview plus four lossless native quadrants, and approved-family reference native overview plus four quadrants. Batch independent image reads. Do not substitute OCR, Python, descriptions or manifest assertions for actual image inspection. Do not read generator prompts, previous critiques, builder explanations, human preference scores, project.json or neighbouring reports. No file modification, shell execution, ratings or approval. Packet: '+job.packetFile+'. Primary lens: original business purpose, this named task, and CEO/CFO/CIO/CTO decision usefulness, trustworthy CBAM authority and buildable application elements. Do not demand every capability or executive card on each screen; judge this screen against its precise canonical scenario and frozen passConditions. Maps are not universally required; focused document/finance/alerts/insights/accessibility workspaces are valid. Preserve truthful synthetic facts and distinguish technical validation, accredited verification, finance review and declarant sign-off. Artwork cannot establish running controls, live AIS/connectors, tested accessibility, legal eligibility, measured savings or software acceptance. Return every exact checkId from packet.criteria once, with pass/fail/blocked, a concrete visible observation, and genuinely inspected evidenceIds. Cite generated-image implicitly or exact listed derivative/document IDs; do not redefine generated-image or invent citations. For each cited evidence item use its exact locator, SHA-256, id and kind from the blind packet. Pass only when the full observable passCondition is satisfied. Blocked means required evidence is unavailable, not cosmetic dislike. Give an explicit executive/business assessment and precise repairRecommendations, not vague taste or weakened criteria. Use exact imageId, attemptId and imageHash from packet.image. Checker is independent multimodal critic. This is agent feedback, never human approval.';
 async function judge(job){checkStop();const label=job.scenarioId+' '+job.purpose+' '+job.attemptId;const result=await ctx.agent(promptFor(job),{label,schema});if(result===null) throw new Error('No valid independent critic result for '+label+'; stop rather than claim a pass.');return {job,result,label};}
 ctx.phase('Freeze campaign execution');
 checkStop();const execution=await recovery.freezeRecoverySources(ctx.runId,carbonHarborReferences.toString());
 await ctx.step('citation-recovery-sources-v1',()=>execution);
 const campaign=await ctx.step('initialize-v1',()=>c.initialize());
 ctx.phase('Audit existing references');
 const initial=await c.state();assert.equal(initial.materialCampaign.id,campaign.campaignId);
 assert(initial.materialCampaign.reassessment,'Recovery requires the completed independently audited initial reassessment.');
 const reassessment=await ctx.step('expanded-business-baseline-v1',()=>c.reassessExisting(ctx.runId));
 assert.equal(initial.materialCampaign.reassessment.id,reassessment.reassessmentId);
 ctx.log('Completed initial reassessment reused by identity; no fresh coverage critics, new baseline or counter reset. Citation-only recovery source amendment saved.');
 for(let batch=0;batch<3;batch++){
  checkStop();const scenarioIds=campaign.scenarios.slice(batch*5,batch*5+5).map(s=>s.scenarioId);
  const planned=await ctx.step('batch-plan-v1:'+batch,async()=>{const state=await c.state();const round=state.rounds.find(r=>r.campaignId===campaign.campaignId&&r.variants.some(v=>v.scenarioId===scenarioIds[0]));if(round){assert.deepEqual(round.variants.map(v=>v.scenarioId),scenarioIds);return {roundId:round.id,existing:true};}const result=await c.planNext();assert(result);assert.deepEqual(result.scenarioIds,scenarioIds);return result;});
  ctx.phase('Review and repair');ctx.log('Processing numbered screens '+(batch*5+1)+'-'+(batch*5+5)+'.');
  while(true){
   checkStop();const state=await c.state();const round=state.rounds.find(r=>r.id===planned.roundId);assert(round);assert.equal(round.campaignId,campaign.campaignId);
   if(round.agentReview.status==='cancelled')throw new Error('User cancelled the reviewed round; stop the campaign.');
   if(['passed','capped','blocked'].includes(round.agentReview.status)){await ctx.step('best-presentation-v1:'+round.id,()=>c.selectCurrentBest());ctx.log('Batch stopped with '+round.agentReview.status+'; residual defects remain explicit, not approved.');break;}
   assert.equal(state.rounds.at(-1).id,round.id,'Only the current unsubmitted round may advance.');
   const waiting=round.variants.filter(v=>v.reviewStatus==='awaiting-review'&&v.status==='succeeded');
   if(waiting.length){const jobs=[];for(const variant of waiting)jobs.push(await ctx.step('iteration-packet-v1:'+variant.id+':'+variant.successfulAttemptId,()=>c.preparePacket(variant.id,'iteration')));const judged=await ctx.parallel(jobs.map(job=>()=>judge(job)));for(const item of judged){if(item===null)throw new Error('A screen critic failed; retain paid images and stop for recovery.');await ctx.step('iteration-audit-record-v1:'+item.job.imageId+':'+item.job.attemptId,()=>recovery.auditAndRecord(c,item.job,item.result,item.label,ctx.runId));}continue;}
   const pending=round.variants.filter(v=>v.status==='pending');
   if(pending.length){const key=pending.map(v=>v.id+':'+v.attempts.length).join('|');await ctx.step('paid-generation-v1:'+round.id+':'+key,async()=>{checkStop();return c.generateCurrent();});continue;}
   const repairable=round.variants.filter(v=>v.reviewStatus==='needs-repair');
   if(repairable.length){const key=repairable.map(v=>v.id+':'+v.successfulAttemptId+':'+v.agentReviews.at(-1).id).join('|');const result=await ctx.step('prepare-repairs-v1:'+round.id+':'+key,()=>c.prepareRepairs());assert(result.prepared.length>0,'No authorized repair was prepared; do not loop without progress.');continue;}
   throw new Error('Unsettled transport or unsupported review state in '+round.id+'. No automatic paid retry or success-shaped fallback.');
  }
 }
 checkStop();ctx.phase('Publish numbered overview');const result=await ctx.step('terminal-reference-inventory-v1',()=>c.finalize(ctx.runId));ctx.log('All fifteen best-reviewed native references and numbered overview persisted; human material approval is still pending and framework has not started.');return result;
}