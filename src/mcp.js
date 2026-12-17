// IIM Kozhikode Roadmap Studio - MCP connector (Model Context Protocol)
// Developed by Prof. Sreejesh S, IIM Kozhikode.
//
// Lets the AI assistant of each person on a roadmap (Claude, ChatGPT and other MCP clients)
// read the roadmap and take part in the review, with the same rules as the web app:
//   - the owner's assistant may draft any step; drafts wait in the studio for the owner's approval
//   - team members' assistants comment, suggest changes and record sign-off in that person's name
//   - viewers' assistants read the audience view the owner chose, nothing more
// Every tool runs inside the roadmap's Durable Object, so it sees exactly what the web app sees.

import { RS, clean, ROLE_LABEL } from './shared.js';

const SERVER = { name: 'iimk-roadmap-studio', title: 'IIM Kozhikode Roadmap Studio', version: '3.0.0' };
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

const INSTRUCTIONS = `This connector opens ONE product roadmap in IIM Kozhikode Roadmap Studio (method by Prof. Sreejesh S, IIM Kozhikode), with the access of ONE person.
Start with get_overview: it says who you are acting for, your role (owner, team member or viewer) and what is waiting.
Rules:
1. Ground everything in the roadmap's inputs. Cite evidence ids (E01), goal codes (G1), idea codes (I05), objective codes (O1) and document refs (D2). Never invent customers, numbers, dates, competitors or sources.
2. The owner decides. Drafts you send with propose_draft are not applied: the owner reviews, edits and approves them in the studio (Build with AI). Placement into Now / Next / Later is done by fixed rules in the studio; you may only review it.
3. Comments, suggestions and sign-offs are recorded in the person's name and are visible to the team. Show the person what you will post and get their agreement before calling add_comment, suggest_change, record_signoff, decide_suggestion or resolve_comment.
4. Write plainly for business readers: short sentences, no hype.
Call get_method_guide for the roadmap method, the feature gate and the placement rules.`;

const METHOD_GUIDE = `IIM Kozhikode roadmap method (Prof. Sreejesh S)

A roadmap has three layers.
A. Main components: product vision (one sentence on how customers benefit, valid 2-3 years); objectives (measurable outcomes with metric, baseline, target, due date, traced to business goals); timeframes Now / Next / Later, each with a period and a confidence level; themes (4-8 customer outcomes, each linked to objectives, personas and evidence); a disclaimer (a statement of intent, not a contract).
B. Supporting components: features (only from the ideas backlog), the target customers (personas) each serves, stage of development (Discovery, Design, Prototype, Beta, Live) and confidence.
C. Additional information: project (dependencies, risks, resourcing), platform (scalability, infrastructure), external drivers (regulation, competition, partners, with dates) and financial context.

Build sequence (each step is suggested, edited and approved by the owner): 1 vision, 2 objectives, 3 themes, 4 features, 5 scores, 6 placement, 7 additional information, 8 disclaimer, 9 quality review.

Scores: D = desirability (customer evidence), F = feasibility (effort, dependencies, platform), V = viability (objectives, business model), each 1-3, total out of 9. Kano type: Basic, Performance or Excitement. Confidence 0-100%.

Feature gate: a feature may appear as a feature (not only at theme level) when its confidence is 60% or more, or it is already in build, or it is validated infrastructure, or it is a stakeholder or regulatory mandate.

Placement rules (applied by the studio, not by AI):
1. No theme: kept off the roadmap (the decision is logged).
2. Fails the feature gate: stays at theme level in Later until a test raises confidence.
3. Now is filled in this order until capacity runs out: mandates, then infrastructure, then work already in build, then DFV 9, then 7-8 (Basic before Performance before Excitement; the critical path to the aha moment breaks ties).
4. Next takes the rest scoring 5 or more, up to its capacity; "not before Next" items wait for Next.
5. Below 5, or no room: Later.
6. A feature never sits before something it depends on: the dependency is pulled forward or the feature moves back.
Guideline: at most one Excitement feature per timeframe.

Audience views: Executives (outcomes, confidence, external and financial context); Engineering (codes, effort, dependencies, project and platform); Sales, marketing and support (outcomes, stage, external drivers); Customers (only Beta and Live items, no dates or confidence).

Real-life process: the owner drafts; the team comments and suggests changes with reasons; the owner meets each stakeholder one-on-one (GROW: goals, reality, options, way forward); sign-off is recorded (agree, agree with comments, disagree); the owner approves baseline version 1; after that every timeframe change is logged with its category, reason, quality-triangle lever (scope, time, resources) and how it was communicated.`;

// ---------------------------------------------------------------- helpers
const text = (obj) => ({ content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 1) }] });
const toolError = (msg) => ({ content: [{ type: 'text', text: msg }], isError: true });
class ToolError extends Error {}
const need = (cond, msg) => { if (!cond) throw new ToolError(msg); };
const strip = (row) => { const o = {}; for (const [k, v] of Object.entries(row || {})) if (k !== '_id' && v !== '' && v !== false && v !== null && v !== undefined) o[k] = v; return o; };
const bucketName = (b) => RS.BNAME[b] || 'Not placed';
const STEP_LABEL = { vision: 'Product vision', objectives: 'Objectives', themes: 'Themes', features: 'Features', scores: 'Scores', additional: 'Additional information', disclaimer: 'Disclaimer', review: 'Quality review', placementReview: 'Review of the placement', extract: 'Extract inputs from a document' };

function wsOf(room) { return RS.normalize(structuredClone(room.rec.doc)); }
function titleOf(ws) { const c = ws.inputs.context; return [c.company, c.product].filter(Boolean).join(' · ') || 'Untitled roadmap'; }

function featureOut(f, ws, A, full) {
  const o = { name: f.name };
  if (A.codes || full) o.code = f.code;
  if (f.description) o.description = f.description;
  o.timeframe = bucketName(f.bucket);
  if (f.themeOnly) o.themeLevelOnly = true;
  if (f.stage) o.stage = f.stage;
  if (A.conf && f.confidence !== '' && f.confidence !== undefined) o.confidencePct = f.confidence;
  if (A.personas && (f.personas || []).length) o.targetCustomers = f.personas;
  if (A.effort && f.effort !== '' && f.effort !== undefined) o.effort = f.effort + ' ' + (ws.inputs.context.capacityUnit || '');
  if (A.deps && f.deps) o.dependsOn = f.deps;
  if (A.codes) { const s = RS.score(f); Object.assign(o, { d: f.d, f: f.f, v: f.v, dfvScore: s, kano: f.kano || undefined }); if (f.mandate) o.mandate = true; if (f.infra) o.infrastructure = true; if (f.inBuild) o.inBuild = true; if (f.critical) o.onCriticalPath = true; }
  if (f.why) o.reason = f.why;
  return o;
}

function roadmapOut(ws, aud, full) {
  const A = RS.AUD[aud] || RS.AUD.exec;
  const v = RS.audienceView(ws, aud);
  const rm = v.rm, c = v.inputs.context;
  const cap = RS.caps(ws), ld = RS.load(ws);
  const timeframes = RS.BUCKETS.map((b) => {
    const t = { timeframe: bucketName(b) };
    if (A.periods && c[b + 'Period']) t.period = c[b + 'Period'];
    if (A.conf && c[b + 'Conf'] !== undefined && c[b + 'Conf'] !== '') t.confidencePct = c[b + 'Conf'];
    if (A.effort && b !== 'later' && cap[b] !== null) t.capacity = `${ld[b]} of ${cap[b]} ${cap.unit} planned`;
    return t;
  });
  const feats = (bk, tid) => rm.features.filter((f) => f.bucket === bk && (tid === undefined || f.themeId === tid)).map((f) => featureOut(f, ws, A, full));
  const out = {
    audience: (RS.AUDIENCES.find((x) => x.k === aud) || {}).label || aud,
    roadmap: titleOf(ws),
    horizon: c.horizon || undefined,
    asOf: c.asOf || undefined,
    status: v.meta.status,
    A_main: {
      vision: rm.vision || '(not approved yet)',
      objectives: rm.objectives.map((o) => strip({ code: o.code, title: o.title, metric: o.metric, baseline: o.baseline, target: o.target, due: o.due })),
      timeframes,
      themes: rm.themes.map((t) => strip({
        name: t.name, outcome: t.outcome,
        objectives: (t.objectiveIds || []).map((id) => (rm.objectives.find((o) => o.id === id) || {}).code).filter(Boolean),
        personas: (t.personas || []).length ? t.personas : undefined,
        now: feats('now', t.id), next: feats('next', t.id), later: feats('later', t.id),
      })),
      disclaimer: rm.disclaimer || '(not approved yet)',
    },
  };
  const noTheme = rm.features.filter((f) => ['now', 'next', 'later'].includes(f.bucket) && !rm.themes.some((t) => t.id === f.themeId));
  if (noTheme.length) out.A_main.featuresWithoutTheme = noTheme.map((f) => featureOut(f, ws, A, full));
  if (A.out) out.notOnRoadmap = rm.features.filter((f) => f.bucket === 'out').map((f) => featureOut(f, ws, A, full));
  if (full) { const un = ws.rm.features.filter((f) => !f.bucket); if (un.length) out.notPlacedYet = un.map((f) => featureOut(f, ws, A, full)); }
  const add = rm.additional;
  const sec = (list) => list.map((x) => strip({ text: x.text, date: x.date, source: x.source, link: x.link }));
  const C = {};
  if (A.project) C.project = sec(add.project);
  if (A.platform) C.platform = sec(add.platform);
  if (A.external) C.externalDrivers = sec(add.external);
  if (A.financial) C.financial = sec(add.financial);
  if (Object.keys(C).length) out.C_additional = C;
  if (A.personas && v.inputs.personas.length) out.targetCustomers = v.inputs.personas.map((p) => strip(p));
  return out;
}

function stakeholderTable(room, ws) {
  const r = room.rec;
  const rows = ws.inputs.stakeholders.filter((s) => s.name).map((s) => {
    const m = r.members.find((x) => !x.revoked && RS.norm(x.name) === RS.norm(s.name));
    const so = r.signoffs.find((x) => RS.norm(x.name) === RS.norm(s.name));
    const isOwner = RS.norm(s.name) === RS.norm(ws.inputs.context.owner);
    const isViewer = m ? m.role === 'viewer' : RS.norm(s.appRole) === 'viewer';
    return strip({ name: s.name, team: s.team, roleOnRoadmap: s.role, needs: s.needs, email: s.email, access: m ? ROLE_LABEL[m.role] + ' (personal link)' : 'no personal link yet', lastActive: m && m.lastSeen ? m.lastSeen + (m.lastVia === 'mcp' ? ' via AI assistant' : ' in the web app') : undefined, aiAssistantConnected: m && m.aiConnectedAt ? true : undefined, signOff: so ? so.stance + (so.note ? ': ' + so.note : '') : isOwner ? 'roadmap owner' : isViewer ? 'not needed (viewer)' : 'not yet', signedOffOnRev: so ? so.rev : undefined });
  });
  r.members.filter((m) => !m.revoked && !rows.some((x) => RS.norm(x.name) === RS.norm(m.name))).forEach((m) => {
    const so = r.signoffs.find((x) => RS.norm(x.name) === RS.norm(m.name));
    rows.push(strip({ name: m.name, team: m.team, email: m.email, access: ROLE_LABEL[m.role] + ' (personal link)', notInStakeholderList: true, lastActive: m.lastSeen || undefined, signOff: so ? so.stance : (m.role === 'viewer' ? 'not needed (viewer)' : 'not yet') }));
  });
  r.signoffs.filter((so) => !rows.some((x) => RS.norm(x.name) === RS.norm(so.name))).forEach((so) => rows.push({ name: so.name, team: so.role || '', access: 'shared team link', signOff: so.stance + (so.note ? ': ' + so.note : '') }));
  return rows;
}

function commentOut(c, all) {
  return strip({ id: c.id, author: c.author, on: c.target ? c.target.label || c.target.type : 'Whole roadmap', text: c.text, status: c.status, at: c.at, viaAiAssistant: c.via === 'mcp' || undefined, replies: all.filter((x) => x.parentId === c.id).map((x) => strip({ id: x.id, author: x.author, text: x.text, at: x.at })) });
}

const TARGET_TYPES = ['roadmap', 'vision', 'objective', 'theme', 'feature', 'disclaimer'];
function target(ws, type, ref) {
  need(TARGET_TYPES.includes(type), 'target_type must be one of: ' + TARGET_TYPES.join(', ') + '.');
  if (['roadmap', 'vision', 'disclaimer'].includes(type)) return RS.resolveTarget(ws, type, type);
  need(String(ref || '').trim(), 'Give "target": the ' + (type === 'theme' ? 'theme name' : type + ' code (for example ' + (type === 'feature' ? 'I05' : 'O1') + ')') + '.');
  const t = RS.resolveTarget(ws, type, String(ref).trim());
  if (!t) {
    const known = type === 'feature' ? ws.rm.features.map((f) => f.code) : type === 'objective' ? ws.rm.objectives.map((o) => o.code) : ws.rm.themes.map((x) => x.name);
    throw new ToolError(`No ${type} "${ref}" on this roadmap. Known: ${known.join(', ') || 'none yet'}.`);
  }
  return t;
}

function itemLabel(step, it) {
  const d = it.data;
  if (step === 'vision') return d.vision;
  if (step === 'objectives') return `${d.code} ${d.title} (${d.metric || 'no metric'}: ${d.baseline || '?'} → ${d.target || '?'})`;
  if (step === 'themes') return `${d.name}: ${d.outcome}`;
  if (step === 'features') return `${d.ideaCode} ${d.name} → theme: ${d.themeName || 'none (kept off the roadmap)'}`;
  if (step === 'scores') return `${d.code} D${d.d || '?'} F${d.f || '?'} V${d.v || '?'} ${d.kano || ''} ${d.confidence !== '' ? d.confidence + '%' : ''}`.trim();
  if (step === 'additional') return `${d.section}: ${d.text}`;
  if (step === 'disclaimer') return d.text;
  if (step === 'review' || step === 'placementReview') return `[${d.severity}] ${d.area}: ${d.issue}`;
  if (step === 'extract') { const r = d.row || {}; return `${d.cat}: ${r.summary || r.name || r.goal || r.driver || JSON.stringify(r).slice(0, 120)}`; }
  return '';
}

function stepPrereq(step, ws) {
  const rm = ws.rm, out = [];
  if (step === 'themes' && !rm.objectives.length) out.push('No objectives are approved yet, so themes cannot link to objectives. Draft and get objectives approved first.');
  if (step === 'features' && !rm.themes.length) out.push('No themes are approved yet. Features map to approved themes only.');
  if (step === 'scores' && !rm.features.length) out.push('No features are approved yet.');
  if (step === 'placementReview' && !rm.features.some((f) => f.bucket)) out.push('No feature has been placed yet. The owner places features by the rules in the studio first.');
  if (step === 'additional' && !rm.features.length) out.push('Approve features first so dependencies can be described.');
  return out;
}

// ---------------------------------------------------------------- tools
const S = (props, required) => ({ type: 'object', properties: props || {}, required: required || [], additionalProperties: false });
const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const WR = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

const TOOLS = [
  { name: 'get_overview', roles: ['owner', 'team', 'viewer'], annotations: Object.assign({ title: 'Roadmap overview and what is waiting' }, RO),
    description: 'Start here. Who you are acting for and their role, the roadmap\'s status, counts, saved versions, and what is waiting for this person (open comments, pending suggestions, missing sign-offs, AI drafts).',
    inputSchema: S() },
  { name: 'get_method_guide', roles: ['owner', 'team', 'viewer'], annotations: Object.assign({ title: 'The IIM Kozhikode roadmap method' }, RO),
    description: 'The roadmap method used by the studio: the three layers, build sequence, scoring, the feature gate, the placement rules, audience views and the review process.',
    inputSchema: S() },
  { name: 'get_roadmap', roles: ['owner', 'team', 'viewer'], annotations: Object.assign({ title: 'Read the roadmap' }, RO),
    description: 'The roadmap: A main components (vision, objectives, timeframes, themes with their Now / Next / Later features, disclaimer), B supporting details per feature and C additional information. Viewers always get the audience view the owner chose.',
    inputSchema: S({ audience: { type: 'string', enum: ['full', 'exec', 'eng', 'gtm', 'ext'], description: 'full = product team (everything), exec = executives and investors, eng = engineering, gtm = sales, marketing and support, ext = customers. Ignored for viewers.' } }) },
  { name: 'get_inputs', roles: ['owner', 'team'], annotations: Object.assign({ title: 'Read the inputs' }, RO),
    description: 'The inputs the roadmap rests on, by category: context, goals, personas, stakeholders, evidence, ideas, journey, bmc, drivers, financial, platform, risks, docs (list of documents). Use "summary" for completeness only.',
    inputSchema: S({ category: { type: 'string', enum: ['summary', 'all', ...RS.CATS.map((c) => c.key)], description: 'Which input category. "all" returns every category except document texts.' } }, ['category']) },
  { name: 'get_document', roles: ['owner', 'team'], annotations: Object.assign({ title: 'Read a source document' }, RO),
    description: 'The full text of one source document (interview notes, reports) by its ref, for example D2.',
    inputSchema: S({ ref: { type: 'string', description: 'Document ref such as D1' } }, ['ref']) },
  { name: 'run_quality_checks', roles: ['owner', 'team'], annotations: Object.assign({ title: 'Run the rule checks' }, RO),
    description: 'The studio\'s fixed rule checks (feature gate, capacity, dependencies, links between objectives, themes, personas and evidence, Kano balance, disclaimer) plus input completeness and capacity use. No AI involved.',
    inputSchema: S() },
  { name: 'get_feedback', roles: ['owner', 'team'], annotations: Object.assign({ title: 'Comments, suggestions and sign-offs' }, RO),
    description: 'The review record: comments with replies, suggested changes with their status, every stakeholder\'s sign-off, and recent activity.',
    inputSchema: S({ include_closed: { type: 'boolean', description: 'Also return resolved comments and decided suggestions (default false).' } }) },
  { name: 'get_step_brief', roles: ['owner', 'team'], annotations: Object.assign({ title: 'Brief for drafting a step' }, RO),
    description: 'The exact instructions, rules, required JSON shape and inputs the studio uses to draft one build step. Follow it, then (owner only) send the result with propose_draft.',
    inputSchema: S({ step: { type: 'string', enum: RS.DRAFT_STEPS }, document_ref: { type: 'string', description: 'Required for step "extract": the document ref, for example D2.' } }, ['step']) },
  { name: 'add_comment', roles: ['owner', 'team'], annotations: Object.assign({ title: 'Post a comment' }, WR),
    description: 'Post a comment on the roadmap, visible to the owner and team, in the name of the person you act for. Confirm the wording with them first.',
    inputSchema: S({
      target_type: { type: 'string', enum: TARGET_TYPES },
      target: { type: 'string', description: 'Feature or objective code (I05, O1) or theme name. Not needed for roadmap, vision or disclaimer.' },
      text: { type: 'string' },
      reply_to_comment_id: { type: 'string', description: 'Reply to this comment instead of starting a new one.' },
      your_name: { type: 'string', description: 'Only used with a shared team link. Personal connections always post under the person\'s own name.' },
    }, ['target_type', 'text']) },
  { name: 'suggest_change', roles: ['owner', 'team'], annotations: Object.assign({ title: 'Suggest a change' }, WR),
    description: 'Propose a specific change with a reason. The owner accepts or rejects it. Fields: feature: bucket (Now, Next, Later, Not on roadmap), name, description, themeId (give the theme name), stage, confidence, personas; theme: name, outcome; objective: title, metric, baseline, target; vision: vision; disclaimer: disclaimer.',
    inputSchema: S({
      target_type: { type: 'string', enum: ['vision', 'objective', 'theme', 'feature', 'disclaimer'] },
      target: { type: 'string', description: 'Feature or objective code, or theme name. Not needed for vision or disclaimer.' },
      field: { type: 'string' },
      proposed: { type: 'string', description: 'The new value' },
      reason: { type: 'string', description: 'Why: cite evidence ids, objectives, risks or dependencies' },
      your_name: { type: 'string', description: 'Only used with a shared team link.' },
    }, ['target_type', 'field', 'proposed', 'reason']) },
  { name: 'record_signoff', roles: ['owner', 'team'], annotations: Object.assign({ title: 'Record sign-off' }, WR),
    description: 'Record where the person stands on the current version of the roadmap. Only call this after the person has told you their stance.',
    inputSchema: S({ stance: { type: 'string', enum: ['agree', 'agree-with-comments', 'disagree'] }, note: { type: 'string' }, your_name: { type: 'string', description: 'Only used with a shared team link.' } }, ['stance']) },
  { name: 'propose_draft', roles: ['owner'], annotations: Object.assign({ title: 'Send a draft for approval' }, WR),
    description: 'Send a drafted build step (in the JSON shape from get_step_brief) to the studio. The studio runs its grounding checks (unknown ids removed, numbers not in the inputs flagged, ideas not in the backlog rejected) and puts the draft in Build with AI for the owner to edit and approve. Nothing changes on the roadmap until the owner approves.',
    inputSchema: S({ step: { type: 'string', enum: RS.DRAFT_STEPS }, draft: { type: 'object', description: 'The JSON object in the shape given by get_step_brief' }, document_ref: { type: 'string', description: 'Required for step "extract".' } }, ['step', 'draft']) },
  { name: 'decide_suggestion', roles: ['owner'], annotations: Object.assign({ title: 'Accept or reject a suggestion' }, { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false }),
    description: 'Accept (the change is applied to the roadmap at once and, after the baseline, written to the change log) or reject (a note to the person is required) a pending suggestion. Get the owner\'s explicit decision first.',
    inputSchema: S({ suggestion_id: { type: 'string' }, decision: { type: 'string', enum: ['accepted', 'rejected'] }, note: { type: 'string', description: 'Required when rejecting: the reason the person will see.' } }, ['suggestion_id', 'decision']) },
  { name: 'resolve_comment', roles: ['owner'], annotations: Object.assign({ title: 'Resolve or reopen a comment' }, WR),
    description: 'Mark a comment resolved (or reopen it).',
    inputSchema: S({ comment_id: { type: 'string' }, reopen: { type: 'boolean' } }, ['comment_id']) },
  { name: 'list_stakeholders', roles: ['owner'], annotations: Object.assign({ title: 'Stakeholders and their sign-off' }, RO),
    description: 'Every stakeholder with what they need, their access, when they were last active (web app or AI assistant) and their sign-off, so the owner can plan one-on-ones and chase sign-off.',
    inputSchema: S() },
];

const PROMPTS = [
  { name: 'review_as_stakeholder', roles: ['team', 'owner'], title: 'Review the roadmap as a stakeholder', description: 'Read the roadmap from your team\'s point of view and prepare comments, suggestions and your sign-off.',
    arguments: [{ name: 'focus', description: 'What matters most to you or your team (optional)', required: false }],
    text: (a) => `Help me review this product roadmap as a stakeholder${a.focus ? ', focusing on: ' + a.focus : ''}.
1. Call get_overview, then get_roadmap (audience "full"), get_feedback and run_quality_checks.
2. Tell me in plain words what the roadmap commits to in Now and Next, what it leaves out, and what affects my team.
3. Propose at most 5 comments or suggested changes, each grounded in the inputs (cite ids). Check get_feedback so you do not repeat what others already raised.
4. Wait for my go-ahead on each before posting with add_comment or suggest_change.
5. Ask me for my stance, then record it with record_signoff.` },
  { name: 'draft_step', roles: ['owner'], title: 'Draft a build step', description: 'Draft one step of the roadmap with the studio\'s rules and send it for your approval.',
    arguments: [{ name: 'step', description: 'vision, objectives, themes, features, scores, additional, disclaimer, review, placementReview', required: true }],
    text: (a) => `Draft the "${a.step}" step of my roadmap.
1. Call get_step_brief with step "${a.step}" and follow it exactly: use only the inputs, cite ids, return the JSON shape it gives.
2. Show me the draft in a short readable form and point out the gaps.
3. When I agree, send it with propose_draft. Then remind me to approve it in the studio under Build with AI.` },
  { name: 'chase_signoffs', roles: ['owner'], title: 'Plan one-on-ones and chase sign-off', description: 'See who has not signed off or disagrees, and prepare one-on-one conversations.',
    arguments: [],
    text: () => `Help me get this roadmap to an approved baseline.
1. Call list_stakeholders and get_feedback.
2. List who has not signed off, who disagrees or agrees with comments, and the open comments and pending suggestions from each person.
3. For each person, draft a short GROW one-on-one plan (goal, reality, options, way forward) using what they need from the roadmap.
4. Draft a short follow-up message for each person who has not responded. Do not post anything; I will send the messages myself.` },
];

function available(list, role) { return list.filter((t) => t.roles.includes(role)); }

// ---------------------------------------------------------------- tool handlers
async function callTool(room, a, name, args) {
  const r = room.rec;
  const ws = wsOf(room);
  const role = a.role;
  const actor = (given) => room.who(a, given);
  const tool = TOOLS.find((t) => t.name === name);
  need(tool, 'Unknown tool: ' + name);
  if (!tool.roles.includes(role)) throw new ToolError(`Your access (${ROLE_LABEL[role]}) does not include ${name}. ${role === 'viewer' ? 'Viewers can read the roadmap only.' : 'Only the roadmap owner can do this.'}`);

  if (name === 'get_overview') {
    const S2 = { comments: r.comments.filter((c) => c.status === 'open' && !c.parentId).length, suggestions: r.suggestions.filter((s) => s.status === 'pending').length };
    const myName = a.member ? a.member.name : null;
    const out = {
      actingFor: myName ? { name: myName, role: ROLE_LABEL[role], team: a.member.team || undefined, access: 'personal connection' } : a.shared === 'owner' ? { name: ws.inputs.context.owner || 'Owner', role: 'Owner', access: 'owner link' } : { role: ROLE_LABEL[role], access: 'shared ' + ({ team: 'team', view: 'viewer' }[a.shared]) + ' link (not tied to a name' + (role === 'viewer' ? ')' : ': pass your_name when you post)') },
      roadmap: titleOf(ws), horizon: ws.inputs.context.horizon || undefined, owner: ws.inputs.context.owner || undefined,
      status: { draft: 'Draft', review: 'Shared for review', baselined: 'Baseline approved', published: 'Published to audiences' }[ws.meta.status] || ws.meta.status,
      baselineVersion: ws.meta.baselineVersion || undefined, revision: r.meta.rev, updatedAt: r.meta.updatedAt,
      versions: (r.meta.versions || []).map((v) => strip({ n: v.n, label: v.label, baseline: v.baseline || undefined, at: v.at })),
      webApp: room.origin + '/ (open your personal link from the invitation to use the web app)',
    };
    if (role === 'viewer') { out.youCan = 'Read the ' + ((RS.AUDIENCES.find((x) => x.k === (ws.viewerAudience || 'exec')) || {}).label || '') + ' view with get_roadmap.'; return text(out); }
    out.counts = { objectives: ws.rm.objectives.length, themes: ws.rm.themes.length, features: ws.rm.features.length, now: ws.rm.features.filter((f) => f.bucket === 'now').length, next: ws.rm.features.filter((f) => f.bucket === 'next').length, later: ws.rm.features.filter((f) => f.bucket === 'later').length, inputCompletenessPct: RS.completeness(ws)._pct };
    out.buildSteps = RS.STEPS.map((s) => `${s.label}: ${ws.steps[s.k] ? 'approved' : 'not approved'}`);
    if (role === 'owner') {
      const team = stakeholderTable(room, ws);
      out.waitingForYou = {
        openComments: S2.comments, pendingSuggestions: S2.suggestions,
        aiDraftsToApprove: r.drafts.filter((d) => d.status === 'new').map((d) => `${STEP_LABEL[d.step] || d.step} from ${d.by} (${d.at})`),
        notSignedOff: team.filter((x) => x.signOff === 'not yet').map((x) => x.name),
        disagree: team.filter((x) => String(x.signOff || '').startsWith('disagree')).map((x) => x.name),
        criticalRuleIssues: RS.checks(ws).filter((x) => x.sev === 'critical').length,
      };
      out.youCan = 'Draft steps (get_step_brief, propose_draft), answer comments and suggestions (resolve_comment, decide_suggestion), check quality and chase sign-off (list_stakeholders). Baselining and publishing are done in the web app.';
    } else {
      const me = myName ? r.signoffs.find((x) => RS.norm(x.name) === RS.norm(myName)) : null;
      out.waitingForYou = {
        yourSignOff: myName ? (me ? `${me.stance} on revision ${me.rev}${me.rev !== r.meta.rev ? ' (the roadmap has changed since: check and confirm)' : ''}` : 'not recorded yet') : 'unknown: shared link',
        yourOpenItems: myName ? { comments: r.comments.filter((c) => c.author === myName && c.status === 'open').length, suggestions: r.suggestions.filter((s) => s.author === myName && s.status === 'pending').length } : undefined,
        decidedOnYourSuggestions: myName ? r.suggestions.filter((s) => s.author === myName && s.status !== 'pending').map((s) => `${s.target && s.target.label}: ${s.status}${s.note ? ' (' + s.note + ')' : ''}`) : undefined,
        teamOpenComments: S2.comments, teamPendingSuggestions: S2.suggestions,
      };
      out.youCan = 'Read the roadmap and inputs, comment (add_comment), suggest changes with a reason (suggest_change) and record your sign-off (record_signoff). Only the owner edits the roadmap.';
    }
    return text(out);
  }

  if (name === 'get_method_guide') return text(METHOD_GUIDE);

  if (name === 'get_roadmap') {
    const aud = role === 'viewer' ? (ws.viewerAudience || 'exec') : (RS.AUD[args.audience] ? args.audience : 'full');
    return text(roadmapOut(ws, aud, role !== 'viewer' && aud === 'full'));
  }

  if (name === 'get_inputs') {
    const cat = String(args.category || 'summary');
    const comp = RS.completeness(ws);
    if (cat === 'summary') return text({ completenessPct: comp._pct, categories: RS.CATS.map((c) => ({ key: c.key, label: c.label, required: !!c.required, status: comp[c.key].st, note: comp[c.key].note, feeds: c.feeds })) });
    const one = (c) => {
      const v = ws.inputs[c.key];
      if (c.type === 'form') return strip(v);
      if (c.type === 'docs') return v.map((d) => ({ ref: d.ref, name: d.name, type: d.type, characters: d.chars || (d.text || '').length }));
      return v.map(strip).filter((x) => Object.keys(x).length);
    };
    if (cat === 'all') { const o = {}; RS.CATS.forEach((c) => { o[c.key] = one(c); }); return text(o); }
    const c = RS.CATS.find((x) => x.key === cat);
    need(c, 'Unknown category ' + cat);
    return text({ category: c.label, why: c.why, feeds: c.feeds, status: comp[c.key].note, rows: one(c) });
  }

  if (name === 'get_document') {
    const d = ws.inputs.docs.find((x) => RS.norm(x.ref) === RS.norm(args.ref));
    need(d, `No document ${args.ref}. Documents: ${ws.inputs.docs.map((x) => x.ref + ' ' + x.name).join('; ') || 'none'}.`);
    return text(`[${d.ref}] ${d.name}\n\n${d.text}`);
  }

  if (name === 'run_quality_checks') {
    const comp = RS.completeness(ws), cap = RS.caps(ws), ld = RS.load(ws);
    const checks = RS.checks(ws);
    return text({
      summary: `${checks.filter((c) => c.sev === 'critical').length} critical, ${checks.filter((c) => c.sev === 'warn').length} warnings, ${checks.filter((c) => c.sev === 'note').length} notes`,
      checks: checks.map((c) => ({ severity: c.sev, area: c.area, issue: c.msg })),
      capacity: { now: `${ld.now} of ${cap.now ?? 'not set'} ${cap.unit}`, next: `${ld.next} of ${cap.next ?? 'not set'} ${cap.unit}`, later: `${ld.later} ${cap.unit} (no capacity limit)` },
      inputCompletenessPct: comp._pct,
      incompleteInputs: RS.CATS.filter((c) => comp[c.key].st !== 'done' && comp[c.key].st !== 'optional').map((c) => `${c.label}: ${comp[c.key].note}`),
    });
  }

  if (name === 'get_feedback') {
    const all = !!args.include_closed;
    const top = r.comments.filter((c) => !c.parentId && (all || c.status === 'open'));
    return text({
      comments: top.map((c) => commentOut(c, r.comments)),
      suggestions: r.suggestions.filter((s) => all || s.status === 'pending').map((s) => strip({ id: s.id, author: s.author, on: s.target && s.target.label, field: s.field, current: s.current, proposed: s.proposed, reason: s.reason, status: s.status, ownerNote: s.note, at: s.at, viaAiAssistant: s.via === 'mcp' || undefined })),
      signOffs: stakeholderTable(room, ws).map((x) => strip({ name: x.name, team: x.team, signOff: x.signOff, signedOffOnRev: x.signedOffOnRev })),
      currentRevision: r.meta.rev,
      recentActivity: r.activity.slice(0, 25).map((x) => `${x.at} ${x.who}: ${x.what}`),
    });
  }

  if (name === 'get_step_brief') {
    const step = String(args.step);
    need(RS.DRAFT_STEPS.includes(step), 'Unknown step. Use one of: ' + RS.DRAFT_STEPS.join(', '));
    let doc = null;
    if (step === 'extract') {
      doc = ws.inputs.docs.find((x) => RS.norm(x.ref) === RS.norm(args.document_ref));
      need(doc, 'Step "extract" needs document_ref, one of: ' + (ws.inputs.docs.map((x) => x.ref).join(', ') || 'no documents yet'));
    }
    const pre = stepPrereq(step, ws);
    return text(`STEP: ${STEP_LABEL[step]}
${pre.length ? 'BEFORE YOU START: ' + pre.join(' ') + '\n' : ''}${role === 'owner' ? `HOW TO SUBMIT: return ONE JSON object in the SHAPE below and send it with propose_draft (step "${step}"${doc ? ', document_ref "' + doc.ref + '"' : ''}). The owner then edits and approves it in the studio.` : 'You are a team member: use this brief to understand how the step is drafted, and send your view with add_comment or suggest_change. Only the owner can send drafts.'}

SYSTEM RULES:
${RS.SYSTEM}

${RS.PROMPTS[step](ws, doc)}`);
  }

  if (name === 'add_comment') {
    let tg = null;
    if (args.reply_to_comment_id) {
      const parent = r.comments.find((x) => x.id === args.reply_to_comment_id);
      need(parent, 'No comment with id ' + args.reply_to_comment_id + '. Use get_feedback to find comment ids.');
      tg = parent.target;
    } else tg = target(ws, args.target_type, args.target);
    const c = await room.addComment(actor(args.your_name), tg, args.text, args.reply_to_comment_id || null, 'mcp');
    return text({ posted: true, id: c.id, author: c.author, on: tg ? tg.label : 'Whole roadmap', note: 'Visible to the owner and team now.' });
  }

  if (name === 'suggest_change') {
    const type = String(args.target_type);
    need(RS.FIELDS[type], 'target_type must be one of: ' + Object.keys(RS.FIELDS).join(', '));
    const tg = target(ws, type, args.target);
    const fieldDef = RS.FIELDS[type].find(([k, l]) => RS.norm(k) === RS.norm(args.field) || RS.norm(l) === RS.norm(args.field) || (k === 'bucket' && ['timeframe', 'bucket'].includes(RS.norm(args.field))) || (k === 'themeId' && RS.norm(args.field) === 'theme'));
    need(fieldDef, `Field "${args.field}" cannot be suggested for a ${type}. Use one of: ${RS.FIELDS[type].map(([k, l]) => k + ' (' + l + ')').join(', ')}.`);
    const field = fieldDef[0];
    const proposed = String(args.proposed || '').trim();
    if (field === 'bucket') need(['now', 'next', 'later', 'not on roadmap', 'out'].includes(RS.norm(proposed)), 'For the timeframe, propose Now, Next, Later or Not on roadmap.');
    if (field === 'themeId') need(ws.rm.themes.some((t) => RS.norm(t.name) === RS.norm(proposed)), 'Propose an existing theme name: ' + ws.rm.themes.map((t) => t.name).join(', '));
    if (field === 'stage') need(RS.OPT.stage.includes(proposed), 'Stage must be one of: ' + RS.OPT.stage.filter(Boolean).join(', '));
    if (field === 'confidence') need(RS.num(proposed) !== null, 'Confidence must be a number from 0 to 100.');
    const s = await room.addSuggestion(actor(args.your_name), tg, field, String(RS.currentValue(ws, tg.type, tg.id, field)), proposed, args.reason, 'mcp');
    return text({ sent: true, id: s.id, author: s.author, on: tg.label, field: fieldDef[1], current: s.current, proposed: s.proposed, note: 'The owner will accept or reject it; check get_feedback later.' });
  }

  if (name === 'record_signoff') {
    const by = actor(args.your_name);
    need(a.member || String(args.your_name || '').trim(), 'You are connected with a shared team link, so give your_name: the name the owner will see on the sign-off.');
    await room.signoff(by, args.stance, args.note, '', a, 'mcp');
    return text({ recorded: true, name: by, stance: args.stance, onRevision: r.meta.rev });
  }

  if (name === 'propose_draft') {
    const step = String(args.step);
    need(RS.DRAFT_STEPS.includes(step), 'Unknown step. Use one of: ' + RS.DRAFT_STEPS.join(', '));
    let j = args.draft;
    if (typeof j === 'string') j = RS.parseJSON(j);
    need(j && typeof j === 'object' && !Array.isArray(j), 'draft must be the JSON object in the shape given by get_step_brief.');
    let doc = null;
    if (step === 'extract') {
      doc = ws.inputs.docs.find((x) => RS.norm(x.ref) === RS.norm(args.document_ref));
      need(doc, 'Step "extract" needs document_ref, one of: ' + (ws.inputs.docs.map((x) => x.ref).join(', ') || 'no documents yet'));
      j.__doc = doc;
    }
    const pre = stepPrereq(step, ws);
    const { items, gaps } = RS.toItems(step, ws, j);
    need(items.length, 'The draft has no usable items for step "' + step + '". Check the JSON shape in get_step_brief.');
    const by = actor();
    const proposal = { step, source: 'mcp', by, provider: 'MCP', model: by + '\'s AI assistant', at: new Date().toISOString(), items: items.map((x) => Object.assign(x, { source: 'mcp' })), gaps };
    const d = await room.addDraft(by, proposal, doc ? { docId: doc.id, docRef: doc.ref } : null);
    return text({
      sent: true, draftId: d.id, step: STEP_LABEL[step],
      items: items.map((it) => strip({ item: itemLabel(step, it), preTicked: it.checked, flags: it.flags.length ? it.flags : undefined })),
      gaps: gaps.length ? gaps : undefined,
      warnings: pre.length ? pre : undefined,
      next: `The owner opens the studio → ${step === 'extract' ? 'Inputs → Source documents' : 'Build with AI → ' + STEP_LABEL[step]} → "Drafts from AI assistants", loads it, edits and approves. Flagged items start unticked.`,
    });
  }

  if (name === 'decide_suggestion') {
    const s = await room.decide(actor(), args.suggestion_id, args.decision === 'accepted' ? 'accepted' : 'rejected', args.note, true, 'mcp');
    return text({ done: true, decision: s.status, on: s.target && s.target.label, from: s.author, roadmapRevision: r.meta.rev, note: s.status === 'accepted' ? 'Applied to the roadmap.' + (ws.meta.baselineVersion && s.field === 'bucket' ? ' Written to the change log.' : '') : 'The person will see your note.' });
  }

  if (name === 'resolve_comment') {
    await room.resolveComment(actor(), args.comment_id, !!args.reopen, 'mcp');
    return text({ done: true, comment: args.comment_id, status: args.reopen ? 'open' : 'resolved' });
  }

  if (name === 'list_stakeholders') return text({ stakeholders: stakeholderTable(room, ws), currentRevision: r.meta.rev });

  throw new ToolError('Unknown tool: ' + name);
}

// ---------------------------------------------------------------- JSON-RPC
export async function handleMcp(room, a, msg, origin) {
  room.origin = origin;
  const id = msg.id;
  const isNote = id === undefined || id === null;
  const ok = (result) => (isNote ? null : { jsonrpc: '2.0', id, result });
  const err = (code, message) => (isNote ? null : { jsonrpc: '2.0', id, error: { code, message } });
  const p = msg.params || {};
  const role = a.role;
  const ws = () => wsOf(room);
  try {
    switch (msg.method) {
      case 'initialize': {
        const asked = p.protocolVersion;
        const who = a.member ? `${a.member.name} (${ROLE_LABEL[role].toLowerCase()})` : `the ${ROLE_LABEL[role].toLowerCase()} role, through a shared link that is not tied to a name`;
        return ok({
          protocolVersion: VERSIONS.includes(asked) ? asked : '2025-06-18',
          capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } },
          serverInfo: SERVER,
          instructions: `Roadmap: ${titleOf(ws())}. You act for ${who}.\n\n` + INSTRUCTIONS,
        });
      }
      case 'notifications/initialized':
      case 'notifications/cancelled':
        return null;
      case 'ping':
        return ok({});
      case 'tools/list':
        return ok({ tools: available(TOOLS, role).map(({ roles, ...t }) => t) });
      case 'tools/call': {
        try { return ok(await callTool(room, a, p.name, p.arguments || {})); }
        catch (e) {
          room.mcpDirty = true; // reload from storage next time, in case anything changed in memory before the error
          if (e instanceof ToolError || (e && e.status && e.status < 500)) return ok(toolError(e.message));
          throw e;
        }
      }
      case 'prompts/list':
        return ok({ prompts: available(PROMPTS, role).map((x) => ({ name: x.name, title: x.title, description: x.description, arguments: x.arguments })) });
      case 'prompts/get': {
        const pr = available(PROMPTS, role).find((x) => x.name === p.name);
        if (!pr) return err(-32602, 'Unknown prompt: ' + p.name);
        const args = p.arguments || {};
        if (pr.name === 'draft_step' && !RS.DRAFT_STEPS.includes(args.step)) return err(-32602, 'step must be one of: ' + RS.DRAFT_STEPS.join(', '));
        return ok({ description: pr.description, messages: [{ role: 'user', content: { type: 'text', text: pr.text(args) } }] });
      }
      case 'resources/list': return ok({ resources: [] });
      case 'resources/templates/list': return ok({ resourceTemplates: [] });
      default:
        return err(-32601, 'Method not found: ' + msg.method);
    }
  } catch (e) {
    room.mcpDirty = true;
    return err(-32603, 'Server error: ' + clean(e && e.message ? e.message : String(e), 300));
  }
}
