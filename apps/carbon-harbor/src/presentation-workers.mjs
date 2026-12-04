import { escape } from './views.mjs';

export const WORKER_CUTAWAYS = Object.freeze([
  {
    id: 'dw-01',
    clip: '01',
    act: 1,
    worker: 'Digital Workers',
    workerRole: 'Teams Autopilots',
    section: 'Teams · Digital Workers',
    duration: '14s',
    videoFile: '01-group-roster.mp4',
    triggerLabel: 'AI Juniors in Microsoft Teams',
    introTitle: 'Digital Workers — AI juniors inside Teams.',
    introLead: 'Autopilots that join mixed human teams and handle the work between formal milestones.',
    videoTitle: '01 / 07 · Shared Teams Group & Adam’s Check-in',
    tiles: [
      ['First-class teammates', 'Dedicated Entra Agent Users right beside people in Teams.'],
      ['Long-horizon autonomy', 'Persistent memory, recurring schedules & proactive outreach.'],
      ['Learn on the job', 'Coached by humans; read-only to the core ledger.'],
    ],
    note: 'Live Teams clip 01/07 (14s). Introduces the Digital Worker / AI Junior / Autopilot concept and shows 4 humans + 2 Entra Agent Users in Carbon Harbor — CBAM 2026 alongside Adam Vávra’s Procurement question.',
  },
  {
    id: 'dw-02',
    clip: '02',
    act: 1,
    worker: '@Barnacle',
    workerRole: 'Compliance Autopilot',
    section: 'Teams · @Barnacle',
    duration: '39s · 14× wait',
    videoFile: '02-barnacle-group.mp4',
    triggerLabel: 'Meet @Barnacle · Compliance Autopilot',
    introTitle: '@Barnacle — Compliance Autopilot.',
    introLead: 'Chases supplier gaps across channels while respecting hard approval boundaries.',
    videoTitle: '02 / 07 · @Barnacle Group Table, Cron & Finance Refusal',
    tiles: [
      ['Long-term memory', 'Remembers supplier context & keeps 1:1 notes private.'],
      ['Multi-channel reach', 'Works in Teams groups, 1:1 chats, cron schedules & email.'],
      ['Learns on the job', 'Adapts playbooks from feedback; never approves funding.'],
    ],
    note: 'Live Teams clip 02/07 (39s, wait 14×). Introduces @Barnacle as a Compliance Autopilot with long-term memory, multi-channel communication (chat, Teams group, cron, email), and on-the-job learning. @Barnacle pulls live MCP gaps, schedules Thursday cron, refuses Finance approval, and proactively DMs Adam.',
  },
  {
    id: 'dw-03',
    clip: '03',
    act: 1,
    worker: '@Barnacle',
    workerRole: 'Compliance Autopilot',
    section: 'Teams · @Barnacle',
    duration: '24s',
    videoFile: '03-adam-barnacle-card.mp4',
    triggerLabel: 'Adam Vávra · Procurement Lead',
    introTitle: 'Adam receives a proactive Adaptive Card in 1:1.',
    introLead: 'Supplier priorities arrive right in Teams — no dashboard chasing required.',
    videoTitle: '03 / 07 · Adam’s Teams: @Barnacle Proactive Adaptive Card',
    tiles: [
      ['Right person, right time', 'Procurement gets SHP-034, SHP-042 & SHP-041 immediately.'],
      ['Native Adaptive Card', 'Clean Teams card with direct link back to Carbon Harbor.'],
      ['Evidence stays core', 'Mariana uploads files & Sofia approves in the app.'],
    ],
    note: 'Live Teams clip 03/07 (24s). Switches to Adam Vávra’s Teams window showing both the group status table and @Barnacle’s proactive 1:1 Adaptive Card (CARBON HARBOR · CBAM COMPLIANCE BRIEF).',
  },
  {
    id: 'dw-04',
    clip: '04',
    act: 2,
    worker: '@Albatross',
    workerRole: 'Growth Autopilot',
    section: 'Teams · @Albatross',
    duration: '54s · 14× wait',
    videoFile: '04-albatross-widget.mp4',
    triggerLabel: 'Meet @Albatross · Growth Autopilot',
    introTitle: '@Albatross — Growth Autopilot.',
    introLead: 'Turns Opportunity Radar findings into interactive Teams workspaces and cross-team action.',
    videoTitle: '04 / 07 · @Albatross 1:1: Interactive Carbon Harbor HTML Widget',
    tiles: [
      ['Commercial scout', 'Monitors live Radar gaps, margins & supply readiness.'],
      ['Interactive Teams UI', 'Builds live Carbon Harbor HTML widgets & Adaptive Cards.'],
      ['Coached on the job', 'Asks confirmation before outreach & logs skill diffs.'],
    ],
    note: 'Live Teams clip 04/07 (54s, waits 14×/6×). Introduces @Albatross as a Growth Autopilot and shows it rendering the sandboxed Carbon Harbor interactive HTML widget inside 1:1 Teams Web; Tomas submits priorities and @Albatross asks confirmation before messaging colleagues.',
  },
  {
    id: 'dw-05',
    clip: '05',
    act: 2,
    worker: '@Albatross',
    workerRole: 'Growth Autopilot',
    section: 'Teams · @Albatross',
    duration: '34s · 10× wait',
    videoFile: '05-albatross-outreach-learning.mp4',
    triggerLabel: 'Tomas confirms outreach',
    introTitle: 'Confirmed outreach + visible on-the-job learning.',
    introLead: 'One approval contacts Sales & Procurement — and shows the exact skill diff.',
    videoTitle: '05 / 07 · Confirmed Outreach & Governed “What I Learned” Diff',
    tiles: [
      ['Verified 1:1 DMs', 'Emma gets Lisbon price ask · Adam gets SHP-041.'],
      ['Visible skill diff', 'Shows “What I learned” right in Teams with Undo.'],
      ['Zero math drift', 'Python CBAM rules never change — only coworker notes.'],
    ],
    note: 'Live Teams clip 05/07 (34s, wait 10×). Tomas confirms outreach; @Albatross sends and verifies DMs to Adam and Emma, then displays its transparent What I learned / dream-reflection skill diff.',
  },
  {
    id: 'dw-06',
    clip: '06',
    act: 2,
    worker: '@Albatross',
    workerRole: 'Growth Autopilot',
    section: 'Teams · @Albatross',
    duration: '12s',
    videoFile: '06-adam-albatross-card.mp4',
    triggerLabel: 'Adam Vávra · Procurement Lead',
    introTitle: 'Adam sees the commercial stakes on SHP-041.',
    introLead: 'Links supplier verification directly to Barcelona’s declined tender.',
    videoTitle: '06 / 07 · Adam’s Teams: Barcelona SIG-BCN-GREEN Card',
    tiles: [
      ['Exact numbers', 'SHP-041 · 1.54 vs 1.20 cap · −3.90% margin.'],
      ['Breaks silos', 'Connects Procurement queue to Iberia Sales pipeline.'],
      ['Honest boundary', 'Verification alone does not unlock the deal.'],
    ],
    note: 'Live Teams clip 06/07 (12s). Adam Vávra opens @Albatross 1:1 showing the native Adaptive Card for SIG-BCN-GREEN / SHP-041 verification triage.',
  },
  {
    id: 'dw-07',
    clip: '07',
    act: 2,
    worker: '@Albatross',
    workerRole: 'Growth Autopilot',
    section: 'Teams · @Albatross',
    duration: '13s',
    videoFile: '07-emma-albatross-card.mp4',
    triggerLabel: 'Emma Hartmann · Iberia Sales',
    introTitle: 'Emma gets the missing Lisbon price brief.',
    introLead: 'Fact-finding in Teams; offer preparation & approval back in Carbon Harbor.',
    videoTitle: '07 / 07 · Emma’s Teams: Lisbon SIG-LIS-INFRA Card',
    tiles: [
      ['Grounded brief', '4 Deals · EUR 6.04m · SIG-LIS-INFRA NeedsFacts.'],
      ['No guessed price', 'Asks Emma for Tejo Infrastructure’s target EUR/t.'],
      ['Back to app next', 'Inês prepares & Sofia approves in Carbon Harbor.'],
    ],
    note: 'Live Teams clip 07/07 (13s). Emma Hartmann opens @Albatross 1:1 showing the native Adaptive Card for Lisbon SIG-LIS-INFRA NeedsFacts and Barcelona sync.',
  },
].map(item => Object.freeze({ ...item, tiles: Object.freeze(item.tiles.map(entry => Object.freeze(entry))) })));

const BY_ID = Object.freeze(Object.fromEntries(WORKER_CUTAWAYS.map(item => [item.id, item])));

const toScenes = item => [
  {
    id: `${item.id}-intro`,
    kind: 'narrative',
    section: item.section,
    title: item.introTitle,
    lead: item.introLead,
    visual: 'worker-intro',
    cutawayId: item.id,
    note: item.note,
  },
  {
    id: `${item.id}-video`,
    kind: 'video',
    section: item.section,
    title: item.videoTitle,
    lead: item.introLead,
    visual: 'worker-video',
    cutawayId: item.id,
    videoSrc: `./video/${item.videoFile}`,
    note: item.note,
  },
];

export const COWORKER_COMPLIANCE_SCENES = Object.freeze(WORKER_CUTAWAYS.filter(item => item.act === 1).flatMap(toScenes));
export const COWORKER_GROWTH_SCENES = Object.freeze(WORKER_CUTAWAYS.filter(item => item.act === 2).flatMap(toScenes));

export function renderWorkerIntro(scene) {
  const item = BY_ID[scene.cutawayId];
  if (!item) throw new Error(`Unknown Digital Worker cutaway ${scene.cutawayId}`);
  const workerClass = item.worker.includes('Albatross') ? 'albatross' : 'barnacle';
  return `<div class="worker-intro">
    <div class="worker-meta">
      <span class="worker-tag worker-${workerClass}">${escape(item.worker)} · ${escape(item.workerRole)}</span>
      <span class="worker-tag person">${escape(item.triggerLabel)}</span>
    </div>
    <div class="presentation-tiles">${item.tiles.map(([head, body]) =>
      `<div><strong>${escape(head)}</strong><span>${escape(body)}</span></div>`).join('')}</div>
  </div>`;
}

export function renderWorkerVideo(scene) {
  const item = BY_ID[scene.cutawayId];
  if (!item) throw new Error(`Unknown Digital Worker cutaway ${scene.cutawayId}`);
  const isAlbatross = item.worker.includes('Albatross');
  return `<div class="story-brand">CARBON HARBOR <span class="demo-label">Synthetic pilot data</span></div>
    <div class="presentation-video-wrap" data-video-clip="${escape(item.clip)}">
      <div class="presentation-video-stage">
        <video id="presentation-video" src="${escape(scene.videoSrc)}" playsinline muted autoplay preload="auto"></video>
        <div class="presentation-video-ended" data-video-ended hidden>Clip finished · Press <strong>→</strong> for next scene or <strong>R</strong> to replay</div>
        <div class="presentation-video-error" data-video-error hidden>
          <strong>Teams clip unavailable (${escape(item.videoFile)})</strong>
          <p>Run <code>python apps/digital-workers/video-production/build_clips.py</code> and rebuild the UI, or press Next scene to continue.</p>
          <button class="primary" data-presentation="next">Continue to next scene</button>
        </div>
      </div>
      <div class="presentation-video-hud" aria-label="Teams video controls">
        <span class="presentation-video-badge worker-${isAlbatross ? 'albatross' : 'barnacle'}">LIVE TEAMS · ${escape(item.worker.toUpperCase())}</span>
        <h1 tabindex="-1" id="presentation-heading" class="presentation-video-title">${escape(item.videoTitle)}</h1>
        <div class="presentation-video-scrub" data-video-scrub title="Seek"><div class="presentation-video-scrub-fill" data-video-fill></div></div>
        <span class="presentation-video-time" data-video-time>0:00 / 0:00</span>
        <button data-presentation="back">← Back</button>
        <button data-video="toggle">Pause</button>
        <button data-video="replay">Replay</button>
        <button data-video="fullscreen">FS</button>
        <button class="primary" data-presentation="next">Next scene →</button>
        <button class="quiet" data-presentation="exit">Exit</button>
      </div>
    </div>`;
}
