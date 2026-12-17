# IIM Kozhikode Roadmap Studio

Developed by Prof. Sreejesh S, Indian Institute of Management Kozhikode.

The Studio builds a product roadmap from your inputs. You upload inputs or type them in. An AI model of your choice suggests each part of the roadmap, and you edit, tick and approve every suggestion. You then share the roadmap with your stakeholders: each person gets a personal link to comment, suggest changes and sign off, and anyone can connect their own AI assistant (Claude, ChatGPT and other apps that support MCP) to the same roadmap with the same access. The owner baselines versions and keeps a change log.

It runs on Cloudflare: one Worker serves the app, the team-space API and the MCP connector, and each shared roadmap is stored in its own Durable Object.

## What is in this repository

| Path | What it is |
|---|---|
| `public/` | The web app (static HTML, CSS and JavaScript). No build step. |
| `public/js/method.js` | The roadmap method shared by the browser and the server: AI prompts, grounding checks, rule-based drafts, audience views, suggestions. |
| `public/samples/` | Airbnb input pack, FreshNest student pack, blank input template and input checklist. The Home page links to them. |
| `src/worker.js` | The Worker: routes `/api/*` (team space) and `/mcp` (MCP connector); everything else is served from `public/`. |
| `src/room.js` | The `RoadmapRoom` Durable Object: one per shared roadmap. Stores the roadmap, comments, suggestions, sign-offs, versions, people with personal access and AI drafts. |
| `src/mcp.js` | The MCP connector: tools and prompts for AI assistants, gated by the person's role. |
| `wrangler.jsonc` | Cloudflare settings: static assets, the Durable Object binding and its migration. |

## Deploy to Cloudflare (from GitHub, in the browser)

You need a free Cloudflare account and this repository on GitHub.

1. In the Cloudflare dashboard open **Workers & Pages** and choose **Create application**.
2. Choose **Get started** next to **Import a repository**, connect your GitHub account, allow Cloudflare to read the repository, and select it.
3. Keep the settings Cloudflare reads from the repository: project name `iimk-roadmap-studio`, build command empty, deploy command `npx wrangler deploy`. The project name must match `name` in `wrangler.jsonc`. Choose **Save and Deploy**.
4. When the build finishes, open the `*.workers.dev` address shown. On the Home page, the "Templates and guides" card should say **"Team sharing is available on this site."**

Every push to the main branch deploys again. The Durable Object uses SQLite storage, which is available on the Workers Free plan.

### Or deploy from your computer

```bash
npm install
npx wrangler login
npx wrangler deploy
```

### Run it locally

```bash
npm install
npx wrangler dev        # http://localhost:8787 with local storage
```

## How people use it

1. **Owner**: builds the roadmap (Inputs → Build with AI → Roadmap), then in **Review and share** moves it to the team space.
2. **People and AI connections**: the owner gives each stakeholder a personal link (team member, viewer or co-owner) and sends the invitation the Studio drafts. The invitation holds a web link and an AI connector address. A shared team link and viewer link also exist for quick use.
3. **Stakeholders** open their link, comment, suggest changes with reasons and record sign-off. Everything they post carries their own name.
4. **AI assistants**: anyone can add their connector address to Claude (Connectors → Add custom connector), ChatGPT (developer mode), Claude Code, Cursor, VS Code and other MCP apps.
5. The owner meets people one-on-one, accepts or rejects suggestions, approves the baseline and publishes audience views. After the baseline every timeframe change is logged.

## The MCP connector

Address: `https://<your-site>/mcp/<roadmap-id>/<key>` (Streamable HTTP, JSON responses). The key is the person's own key, so the assistant has exactly that person's access.

- Clients that always sign in first (Claude's custom connectors, for example) go through a small OAuth 2.1 flow on the site: discovery, dynamic registration, a "Connect your AI assistant?" page showing the roadmap and role, and a PKCE-checked token. The key still decides access on every request.
- The short address `https://<your-site>/mcp` also works: on the "Connect your AI assistant?" page the person pastes their connector address once, and the token carries it.
- Clients that prefer a header can send `Authorization: Bearer <roadmap-id>.<key>` to `https://<your-site>/mcp`.

| Tool | Owner | Team member | Viewer |
|---|---|---|---|
| `get_overview`: who you act for, status, what is waiting | ✓ | ✓ | ✓ |
| `get_method_guide`: the roadmap method and placement rules | ✓ | ✓ | ✓ |
| `get_roadmap`: sections A, B and C for an audience | ✓ | ✓ | own audience view only |
| `get_inputs`, `get_document`: the inputs and source documents | ✓ | ✓ | |
| `run_quality_checks`: the Studio's rule checks, completeness, capacity | ✓ | ✓ | |
| `get_feedback`: comments, suggestions, sign-offs, activity | ✓ | ✓ | |
| `get_step_brief`: the exact instructions and JSON shape for a build step | ✓ | ✓ | |
| `add_comment`, `suggest_change`, `record_signoff` (in the person's name) | ✓ | ✓ | |
| `propose_draft`: send a drafted step; it waits in Build with AI for approval | ✓ | | |
| `decide_suggestion`, `resolve_comment` | ✓ | | |
| `list_stakeholders`: access, last activity and sign-off per person | ✓ | | |

Prompts: `review_as_stakeholder` (owner, team), `draft_step` and `chase_signoffs` (owner).

The rules are the same as in the app: drafts from AI assistants run through the same grounding checks (unknown ids removed, numbers not found in the inputs flagged, ideas outside the backlog rejected), nothing reaches the roadmap until the owner approves it, and Now / Next / Later placement is done by the fixed rules, not by AI.

## Security and privacy

- Keys are random, stored only as SHA-256 hashes, and can be replaced or removed at any time (the old link stops working at once).
- Viewers, in the browser and through MCP, receive only the audience view the owner chose; inputs, comments and scores stay out.
- AI provider keys for in-app drafting stay in each person's browser and are never stored on the server.
- A personal link or connector address gives that person's access to anyone who has it: treat it like a password.

## API (for reference)

All routes take the key in the `X-RS-Key` header: `GET /api/health`, `POST /api/ai` (relay to an allow-listed AI provider), `POST /api/rm` (create), `GET|PUT /api/rm/:id`, `POST /api/rm/:id/comment`, `.../comment/:cid/resolve`, `.../suggest`, `.../suggest/:sid/decide`, `.../signoff`, `.../version`, `GET .../version/:n`, `.../rotate`, `.../member`, `.../member/:mid/rekey`, `.../member/:mid/revoke`, `.../draft/:did`.
