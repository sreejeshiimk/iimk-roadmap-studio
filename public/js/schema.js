/* IIM Kozhikode Roadmap Studio - data model and input categories
   Developed by Prof. Sreejesh S, IIM Kozhikode */
(function () {
  const RS = (globalThis.RS = globalThis.RS || {});

  const OPT = {
    lifecycle: ['', 'Introduction', 'Growth', 'Maturity', 'Decline'],
    kano: ['', 'Basic', 'Performance', 'Excitement'],
    stage: ['', 'Discovery', 'Design', 'Prototype', 'Beta', 'Live'],
    notBefore: ['', 'Now', 'Next', 'Later'],
    sourceType: ['', 'Interview', 'Survey', 'Support data', 'Analytics', 'Experiment', 'Public data', 'Stakeholder', 'Sales request', 'Competitor', 'Document', 'Other'],
    provenance: ['', 'Verified public', 'Internal data', 'Illustrative', 'AI draft'],
    appRole: ['', 'Owner', 'Team', 'Viewer'],
    score: ['', '1', '2', '3'],
  };

  // Every input category: key, label, why it matters, where it goes on the roadmap, completeness rule
  const CATS = [
    {
      key: 'context', label: 'Company and product context', type: 'form', required: true,
      why: 'Sets the scope: who the roadmap is for, the planning horizon, the timeframe buckets and the team capacity.',
      feeds: 'Header, timeframes, capacity, vision',
      fields: [
        { k: 'company', label: 'Company', req: 1 },
        { k: 'product', label: 'Product or product area', req: 1 },
        { k: 'team', label: 'Team name' },
        { k: 'owner', label: 'Roadmap owner (name)', req: 1 },
        { k: 'ownerEmail', label: 'Owner email' },
        { k: 'horizon', label: 'Planning horizon (e.g. 2027)', req: 1 },
        { k: 'asOf', label: 'As-of date' },
        { k: 'nowPeriod', label: 'Now = which period?', req: 1, ph: 'Q1 2027' },
        { k: 'nextPeriod', label: 'Next = which period?', req: 1, ph: 'Q2–Q3 2027' },
        { k: 'laterPeriod', label: 'Later = which period?', req: 1, ph: 'Q4 2027 and beyond' },
        { k: 'nowConf', label: 'Now confidence %', type: 'num', ph: '75' },
        { k: 'nextConf', label: 'Next confidence %', type: 'num', ph: '50' },
        { k: 'laterConf', label: 'Later confidence %', type: 'num', ph: '25' },
        { k: 'nowCapacity', label: 'Capacity in Now', type: 'num', req: 1 },
        { k: 'nextCapacity', label: 'Capacity in Next', type: 'num', req: 1 },
        { k: 'capacityUnit', label: 'Capacity unit', ph: 'sprint-weeks' },
        { k: 'lifecycle', label: 'Product lifecycle stage', type: 'sel', opts: OPT.lifecycle, req: 1 },
        { k: 'lifecycleNote', label: 'Lifecycle note', type: 'long' },
        { k: 'productDescription', label: 'What the product does today', type: 'long', req: 1 },
        { k: 'strategy', label: 'Company strategy and direction', type: 'long', req: 1 },
        { k: 'leadershipBrief', label: 'Leadership brief / rules for this roadmap', type: 'long' },
        { k: 'visionNotes', label: 'Vision notes (draft wording, if any)', type: 'long' },
        { k: 'constraints', label: 'Constraints (budget, people, technology, regulation)', type: 'long' },
        { k: 'disclaimerNotes', label: 'Disclaimer notes', type: 'long' },
      ],
    },
    {
      key: 'goals', label: 'Business goals and metrics', type: 'table', min: 2, required: true,
      why: 'Objectives must be measurable. Each goal needs a metric, a baseline and a target.',
      feeds: 'Objectives (section A)',
      cols: [
        { k: 'code', label: 'Code', w: 60 }, { k: 'goal', label: 'Goal', w: 220 }, { k: 'metric', label: 'Metric', w: 200 },
        { k: 'baseline', label: 'Baseline', w: 90 }, { k: 'target', label: 'Target', w: 90 }, { k: 'due', label: 'Due', w: 80 },
        { k: 'owner', label: 'Owner', w: 110 }, { k: 'source', label: 'Source', w: 140 },
      ],
    },
    {
      key: 'personas', label: 'Customers and personas', type: 'table', min: 2, required: true,
      why: 'Every roadmap item must serve a named customer. Personas come from research, not imagination.',
      feeds: 'Target customers (section B)',
      cols: [
        { k: 'name', label: 'Persona', w: 140 }, { k: 'kind', label: 'Type (user, buyer…)', w: 110 }, { k: 'profile', label: 'Profile', w: 200 },
        { k: 'job', label: 'Job to be done', w: 200 }, { k: 'frustration', label: 'Core frustration', w: 200 }, { k: 'quote', label: 'Quote', w: 180 }, { k: 'source', label: 'Source', w: 120 },
      ],
    },
    {
      key: 'stakeholders', label: 'Stakeholders and team', type: 'table', min: 3, required: true,
      why: 'Who gives to and needs from the roadmap. Used for one-on-ones, sign-off and sharing.',
      feeds: 'Review and sign-off, sharing',
      cols: [
        { k: 'name', label: 'Name', w: 140 }, { k: 'team', label: 'Team', w: 140 }, { k: 'role', label: 'Role on roadmap', w: 150 }, { k: 'email', label: 'Email', w: 180 },
        { k: 'gives', label: 'Gives', w: 170 }, { k: 'needs', label: 'Needs', w: 170 }, { k: 'appRole', label: 'Access', type: 'sel', opts: OPT.appRole, w: 90 },
      ],
    },
    {
      key: 'evidence', label: 'Customer and market evidence', type: 'table', min: 5, required: true,
      why: 'Interviews, surveys, support data, analytics, experiments and public facts. Themes are built from this.',
      feeds: 'Themes, objectives, features',
      cols: [
        { k: 'id', label: 'ID', w: 55 }, { k: 'date', label: 'Date', w: 90 }, { k: 'sourceType', label: 'Source type', type: 'sel', opts: OPT.sourceType, w: 120 },
        { k: 'source', label: 'Source', w: 150 }, { k: 'summary', label: 'What it says', w: 300 }, { k: 'count', label: 'Count', w: 60 }, { k: 'base', label: 'Out of', w: 60 },
        { k: 'theme', label: 'Theme hint', w: 150 }, { k: 'provenance', label: 'Provenance', type: 'sel', opts: OPT.provenance, w: 120 }, { k: 'link', label: 'Link', w: 150 },
      ],
    },
    {
      key: 'ideas', label: 'Ideas backlog (candidate features)', type: 'table', min: 5, required: true,
      why: 'Every idea with its source. Effort, dependencies and scores make prioritisation possible.',
      feeds: 'Features, scoring, placement',
      cols: [
        { k: 'code', label: 'Code', w: 60 }, { k: 'name', label: 'Idea', w: 220 }, { k: 'description', label: 'Description', w: 240 }, { k: 'theme', label: 'Theme hint', w: 150 },
        { k: 'source', label: 'Where it came from', w: 160 }, { k: 'requestedBy', label: 'Requested by', w: 120 }, { k: 'effort', label: 'Effort', type: 'num', w: 60 },
        { k: 'deps', label: 'Depends on', w: 90 }, { k: 'confidence', label: 'Confidence %', type: 'num', w: 80 },
        { k: 'd', label: 'D', type: 'sel', opts: OPT.score, w: 50 }, { k: 'f', label: 'F', type: 'sel', opts: OPT.score, w: 50 }, { k: 'v', label: 'V', type: 'sel', opts: OPT.score, w: 50 },
        { k: 'kano', label: 'Kano', type: 'sel', opts: OPT.kano, w: 110 }, { k: 'stage', label: 'Stage', type: 'sel', opts: OPT.stage, w: 100 },
        { k: 'mandate', label: 'Mandate', type: 'bool', w: 70 }, { k: 'infra', label: 'Infrastructure', type: 'bool', w: 80 }, { k: 'inBuild', label: 'In build', type: 'bool', w: 70 },
        { k: 'notBefore', label: 'Not before', type: 'sel', opts: OPT.notBefore, w: 90 }, { k: 'personas', label: 'Personas', w: 150 }, { k: 'notes', label: 'Notes', w: 200 },
      ],
    },
    {
      key: 'journey', label: 'User journey map', type: 'table', min: 4,
      why: 'The steps a customer takes, where it hurts, and the aha moment. Shapes the critical path.',
      feeds: 'Themes, critical path',
      cols: [
        { k: 'persona', label: 'Persona', w: 120 }, { k: 'step', label: 'Step', w: 150 }, { k: 'action', label: 'Action', w: 180 }, { k: 'emotion', label: 'Emotion', w: 110 },
        { k: 'pain', label: 'Pain point', w: 200 }, { k: 'opportunity', label: 'Opportunity', w: 200 }, { k: 'aha', label: 'Aha moment', type: 'bool', w: 80 },
      ],
    },
    {
      key: 'bmc', label: 'Business model canvas', type: 'form',
      why: 'The ecosystem: partners, resources, channels, revenue. It often reveals constraints that become roadmap rules.',
      feeds: 'Constraints, financial and platform context',
      fields: [
        { k: 'partners', label: 'Key partners', type: 'long' }, { k: 'activities', label: 'Key activities', type: 'long' }, { k: 'resources', label: 'Key resources', type: 'long' },
        { k: 'value', label: 'Value proposition', type: 'long' }, { k: 'relationships', label: 'Customer relationships', type: 'long' }, { k: 'channels', label: 'Channels', type: 'long' },
        { k: 'segments', label: 'Customer segments', type: 'long' }, { k: 'costs', label: 'Cost structure', type: 'long' }, { k: 'revenue', label: 'Revenue streams', type: 'long' },
        { k: 'decisions', label: 'Roadmap rules that come out of the canvas', type: 'long' },
      ],
    },
    {
      key: 'drivers', label: 'External drivers', type: 'table', min: 1,
      why: 'Regulation, competition, partner and market events with dates. They can force timing.',
      feeds: 'Additional information: external drivers',
      cols: [{ k: 'driver', label: 'Driver', w: 240 }, { k: 'date', label: 'Date', w: 120 }, { k: 'effect', label: 'Effect on the roadmap', w: 260 }, { k: 'source', label: 'Source', w: 160 }, { k: 'link', label: 'Link', w: 180 }],
    },
    {
      key: 'financial', label: 'Financial context', type: 'table', min: 1,
      why: 'Market opportunity, revenue and cost context executives expect to see.',
      feeds: 'Additional information: financial',
      cols: [{ k: 'item', label: 'Item', w: 240 }, { k: 'value', label: 'Value', w: 200 }, { k: 'source', label: 'Source', w: 180 }, { k: 'link', label: 'Link', w: 200 }],
    },
    {
      key: 'platform', label: 'Platform and technology', type: 'table', min: 1,
      why: 'Scalability, infrastructure and technical limits engineering needs on the roadmap.',
      feeds: 'Additional information: platform',
      cols: [{ k: 'item', label: 'Consideration', w: 220 }, { k: 'detail', label: 'Detail', w: 360 }, { k: 'source', label: 'Source', w: 160 }],
    },
    {
      key: 'risks', label: 'Project risks and dependencies', type: 'table', min: 1,
      why: 'Schedule risks, cross-team dependencies and resourcing issues.',
      feeds: 'Additional information: project',
      cols: [{ k: 'item', label: 'Risk or dependency', w: 240 }, { k: 'detail', label: 'Detail', w: 320 }, { k: 'owner', label: 'Owner', w: 130 }, { k: 'related', label: 'Related ideas', w: 110 }],
    },
    {
      key: 'docs', label: 'Source documents', type: 'docs',
      why: 'Interview notes, research reports, meeting notes. The AI reads these and cites them.',
      feeds: 'Evidence (via extraction), AI context',
    },
  ];

  const BUCKETS = ['now', 'next', 'later'];
  const AUDIENCES = [
    { k: 'full', label: 'Product team (everything)' },
    { k: 'exec', label: 'Executives and investors' },
    { k: 'eng', label: 'Engineering' },
    { k: 'gtm', label: 'Sales, marketing and support' },
    { k: 'ext', label: 'Customers (external)' },
  ];

  const STEPS = [
    { k: 'vision', label: 'Product vision', what: 'One sentence on how customers benefit. The North Star.' },
    { k: 'objectives', label: 'Objectives', what: 'Measurable outcomes with metric, baseline and target.' },
    { k: 'themes', label: 'Themes', what: 'Customer outcomes built from the evidence, each linked to objectives and personas.' },
    { k: 'features', label: 'Features', what: 'Ideas from the backlog mapped to themes and personas, with descriptions.' },
    { k: 'scores', label: 'Scores', what: 'Desirability, feasibility, viability (1–3 each), Kano type and confidence.' },
    { k: 'placement', label: 'Placement', what: 'Now / Next / Later by rules: feature gate, mandates, enablers, scores, capacity, dependencies.' },
    { k: 'additional', label: 'Additional information', what: 'Project, platform, external drivers and financial context for each audience.' },
    { k: 'disclaimer', label: 'Disclaimer', what: 'A statement of intent, not a contract.' },
    { k: 'review', label: 'Quality review', what: 'Rule checks plus an AI critique before you share it.' },
  ];

  function uid(p) { return (p || 'x') + Math.random().toString(36).slice(2, 9); }

  function blankInputs() {
    const inp = {};
    for (const c of CATS) inp[c.key] = c.type === 'form' ? {} : [];
    return inp;
  }

  function blankWorkspace(ctx) {
    const inputs = blankInputs();
    Object.assign(inputs.context, ctx || {});
    return {
      schema: 'iimk-rs-2',
      id: uid('w'),
      createdAt: new Date().toISOString(),
      meta: { title: '', status: 'draft', baselineVersion: null },
      inputs,
      rm: { vision: '', visionWhy: '', objectives: [], themes: [], features: [], additional: { project: [], platform: [], external: [], financial: [] }, disclaimer: '', review: null },
      steps: {},
      proposals: {},
      changelog: [],
      aiLog: [],
      viewerAudience: 'exec',
    };
  }

  function normalize(ws) {
    if (!ws || typeof ws !== 'object') return blankWorkspace();
    const b = blankWorkspace();
    ws.schema = 'iimk-rs-2';
    ws.meta = Object.assign({}, b.meta, ws.meta || {});
    ws.inputs = Object.assign(b.inputs, ws.inputs || {});
    for (const c of CATS) if (c.type !== 'form' && !Array.isArray(ws.inputs[c.key])) ws.inputs[c.key] = [];
    for (const c of CATS) if (c.type === 'form' && (typeof ws.inputs[c.key] !== 'object' || Array.isArray(ws.inputs[c.key]))) ws.inputs[c.key] = {};
    ws.rm = Object.assign(b.rm, ws.rm || {});
    ws.rm.additional = Object.assign({ project: [], platform: [], external: [], financial: [] }, ws.rm.additional || {});
    ['objectives', 'themes', 'features'].forEach((k) => { if (!Array.isArray(ws.rm[k])) ws.rm[k] = []; });
    ws.steps = ws.steps || {};
    ws.proposals = ws.proposals || {};
    ws.changelog = ws.changelog || [];
    ws.aiLog = ws.aiLog || [];
    ws.viewerAudience = ws.viewerAudience || 'exec';
    // give every table row an id
    for (const c of CATS) if (c.type === 'table') ws.inputs[c.key].forEach((r) => { if (!r._id) r._id = uid('r'); });
    ws.inputs.docs.forEach((d) => { if (!d.id) d.id = uid('d'); });
    // evidence ids
    let n = 0;
    ws.inputs.evidence.forEach((e) => { n++; if (!e.id) e.id = 'E' + String(n).padStart(2, '0'); });
    let g = 0;
    ws.inputs.goals.forEach((e) => { g++; if (!e.code) e.code = 'G' + g; });
    let i = 0;
    ws.inputs.ideas.forEach((e) => { i++; if (!e.code) e.code = 'I' + String(i).padStart(2, '0'); });
    ws.inputs.docs.forEach((d, k) => { d.ref = 'D' + (k + 1); });
    return ws;
  }

  function completeness(ws) {
    const out = {};
    let done = 0, total = 0;
    for (const c of CATS) {
      let st = 'missing', note = '';
      const v = ws.inputs[c.key];
      if (c.type === 'form') {
        const fields = c.fields;
        const req = fields.filter((f) => f.req);
        const filledReq = req.filter((f) => String(v[f.k] ?? '').trim()).length;
        const filled = fields.filter((f) => String(v[f.k] ?? '').trim()).length;
        if (c.key === 'bmc') { st = filled >= 7 ? 'done' : filled > 0 ? 'partial' : 'missing'; note = filled + ' of 10 blocks'; }
        else { st = filledReq === req.length ? 'done' : filled > 0 ? 'partial' : 'missing'; note = filledReq + ' of ' + req.length + ' required fields'; }
      } else if (c.type === 'docs') {
        st = v.length ? 'done' : 'optional'; note = v.length + ' document' + (v.length === 1 ? '' : 's');
      } else {
        const rows = v.filter((r) => Object.keys(r).some((k) => k !== '_id' && String(r[k] ?? '').trim())).length;
        st = rows >= (c.min || 1) ? 'done' : rows > 0 ? 'partial' : 'missing';
        note = rows + ' row' + (rows === 1 ? '' : 's') + (c.min ? ' (aim for ' + c.min + '+)' : '');
        if (c.key === 'ideas' && rows) {
          const withEffort = v.filter((r) => String(r.effort ?? '').trim()).length;
          if (withEffort < rows) note += ' · ' + (rows - withEffort) + ' without effort';
        }
        if (c.key === 'goals' && rows) {
          const full = v.filter((r) => String(r.metric ?? '').trim() && String(r.baseline ?? '').trim() && String(r.target ?? '').trim()).length;
          if (full < rows) { note += ' · ' + (rows - full) + ' missing metric/baseline/target'; if (st === 'done') st = 'partial'; }
        }
      }
      if (c.type !== 'docs') { total++; if (st === 'done') done++; else if (st === 'partial') done += 0.5; }
      out[c.key] = { st, note };
    }
    out._pct = Math.round((done / total) * 100);
    return out;
  }

  Object.assign(RS, { OPT, CATS, BUCKETS, AUDIENCES, STEPS, uid, blankWorkspace, normalize, completeness });
})();
