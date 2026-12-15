# 3D Portfolio Platform: Product Blueprint

*Prepared 15 December 2026 · Research and strategy only, no application code · Intended as the input document for Google Antigravity*

## How to read this document

Every factual claim about a competitor or platform carries a tag:

- **\[V\]** Verified during research for this document. A source URL is given.
- **\[B\]** Background knowledge that I did not re-check today. Verify before relying on it.
- **\[S\]** My own suggestion or opinion. Not a fact about the market.

Where a product's own marketing and a third-party review disagree, I say so. I have not claimed any competitor capability I could not source.

---

## 0. Executive summary: seven findings that change the brief

1. **Two of your reference products no longer exist.** Read.cv was acquired by Perplexity and fully wound down on 16 May 2025 **\[V\]** ([TechCrunch](https://techcrunch.com/2025/01/17/perplexity-acquires-read-cv-a-social-media-platform-for-professionals/), [Neowin](https://www.neowin.net/amp/readcv-announces-acquisition-by-perplexity-as-it-begins-winding-down-operations/)). Bento.me shut down on 13 February 2026 after Linktree acquired it, and its links now redirect to Linktree **\[V\]** ([AlternativeTo](https://alternativeto.net/news/2025/12/bento-to-shut-down-in-2026-as-linktree-takes-over-and-offers-migration-path), [brandID review](https://brandid.app/reviews/bento/)). Use them as design inspiration only, and treat them as a warning: users who build their identity on a platform get hurt when it disappears. **Data portability should be a headline feature, not a footnote.** **\[S\]**
2. **"AI builds your site from a prompt" is no longer a differentiator.** Framer now ships an in-canvas AI agent and lets external agents such as Claude Code, Cursor and Codex connect to it **\[V\]** ([Framer AI](https://www.framer.com/wireframer/)). Wix launched its Harmony editor with an "Aria" AI agent in January 2026 **\[V, via third-party review\]** ([aThemes comparison](https://athemes.com/?p=2264394)). You win on **career-specific intelligence**, not generic site generation. **\[S\]**
3. **LinkedIn import is far narrower than you probably assume.** The standard "Sign In with LinkedIn using OpenID Connect" product returns only name, headline, photo and email **\[V\]** ([Microsoft Learn](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2)). It does **not** return work history. A separate Member Data Portability API exists, but one developer's documentation says only EEA members can consent to it **\[V, secondary source\]** ([PyPI package notes](https://pypi.org/project/keos-linkedin-memberdata-mcp/)). Practical plan: let users upload their LinkedIn PDF or data export, and never scrape.
4. **Vercel's free tier forbids commercial use.** The Hobby plan is restricted to non-commercial personal use **\[V\]** ([Vercel docs](https://vercel.com/docs/plans/hobby), [fair use guidelines](https://vercel.com/docs/limits/fair-use-guidelines.md)). Fine for a hobby prototype, wrong for a SaaS with paying users. For a free, commercial-allowed path, Cloudflare is the stronger candidate, and Cloudflare is consolidating Pages into Workers, so build on **Workers with static assets** **\[V, secondary source\]** ([Puter comparison](https://developer.puter.com/blog/cloudflare-pages-alternatives/)).
5. **Free Gemini API keys are fine for development but wrong for real resumes.** Google's pricing page lists free-tier content as used to improve its products, and paid-tier content as not **\[V\]** ([Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing)). Resumes are personal data. Develop with synthetic resumes or a local model; use a paid, no-training tier before real users arrive. **\[S\]**
6. **A Vite single-page app is the wrong delivery format for public portfolios.** Social link previews, SEO and first paint all need real HTML. The editor can be an SPA; **published portfolios must be pre-rendered static output** with the 3D layer loaded on top. **\[S\]**
7. **3D must be progressive enhancement.** A recruiter opening 40 portfolios needs a readable page in seconds. Every portfolio ships with a fast 2D "Recruiter mode" generated from the same data, and the 3D scene is the premium layer, never the only path. **\[S\]**

---

## 1. Product vision and positioning

### Vision **\[S\]**

A person's career, rendered as a place worth visiting. One structured profile of real work, shown as an interactive 3D portfolio for people who want to be remembered, and as a clean, fast document for people who need to decide in thirty seconds.

### Positioning statement **\[S\]**

> For students, developers and designers who are applying for work, **\[Product\]** turns a resume and real evidence (GitHub, projects, case studies) into a fast 3D portfolio and a recruiter-friendly view. Unlike general site builders, it starts from your career data, never invents claims, and lets you leave with everything you own.

### What we are not **\[S\]**

- Not a general website builder. Framer, Webflow and Wix Studio are far ahead there and will stay ahead.
- Not a 3D authoring tool. Spline does that. We consume 3D, we do not make users model it.
- Not a social network. Read.cv's fate is the argument against it.

### Core principles **\[S\]**

1. **One source of truth.** The *Career Profile* (structured data) feeds the 3D site, the recruiter view, the PDF/DOCX resume and the JSON export. Edit once, everything updates.
2. **Evidence over adjectives.** Generated text must trace back to something the user supplied or something verifiable (a repo, a link). Unsupported claims are flagged, not published.
3. **Fast by default.** A performance budget is a product requirement, not an optimization pass.
4. **Leave any time.** Full export of data and a standalone static site.
5. **Be critical about scope.** Every feature below is tiered; most "nice" features are deliberately pushed to V2 or V3.

Product names are placeholders. Check trademarks and domains before committing to any.

---

## 2. Competitor research and inspiration

### 2.1 Verified findings per product

| Product | What I verified | Pattern worth borrowing | What to avoid |
| --- | --- | --- | --- |
| **Framer** ([framer.com](https://www.framer.com/), [AI page](https://www.framer.com/wireframer/)) | **\[V\]** In-canvas AI agent; Wireframer generates responsive layouts from text prompts; Workshop builds components from plain-English descriptions and gives them property controls ([Framer update](https://www.framer.com/updates/workshop)); external agents (Claude Code, Cursor, Codex) can connect; CMS, built-in analytics and A/B testing. Wireframer, Workshop and Vector launched to all users in May 2025 ([BusinessWire](https://www.businesswire.com/news/home/20250521574932/en)). A reviewer says Wireframer lags on visual sophistication ([dev.to review](https://dev.to/jangwook_kim_e31e7291ad98/framer-review-2026-the-ai-website-builder-designers-actually-want-complete-guide-33gn)). | AI proposes, human keeps control. Component-level AI with editable properties. | A blank-canvas editor. Our users should never face an empty canvas. |
| **Wix Studio / Wix** ([wix.com/studio](https://www.wix.com/studio)) | **\[V, third-party\]** Harmony editor (Jan 2026) with an Aria AI agent; Wix Studio's AI site-structure generator asks structured questions first (business type, name, audience, what makes it unique) ([Website Builder Expert](https://www.websitebuilderexpert.com/website-builders/wix-studio-vs-webflow/)). Zapier's reviewer called Wix's generated output "still pretty generic" ([Zapier](https://www.zapier.com/blog/webflow-vs-wix)). | A structured intake questionnaire *before* generation. | Generic output. This is the weakness to exploit. |
| **Webflow** ([webflow.com](https://webflow.com/)) | **\[V, third-party\]** AI site builder takes an open-ended prompt; steeper learning curve; real-time multi-user collaboration reported for February 2026 ([aThemes](https://athemes.com/?p=2264394)). | Structured content collections (CMS thinking) mapped to our Career Profile. | Designer-level complexity. |
| **Spline** ([spline.design](https://spline.design/solutions/3d-websites)) | **\[V\]** Browser-based 3D design tool; has an AI agent; code export; community 3D website templates to remix. | A remixable template gallery. Pre-built scenes users configure rather than model. | Teaching users 3D modelling. |
| **Dora** ([dora.run](https://www.dora.run/), homepage not fetched) | **\[V, third-party\]** No-code builder with 3D as a native element, `.glb`/`.gltf` import, keyframe animation, Figma import, constraint-based layout; its AI alpha generated a site from one line of text ([Hack Design toolkit](https://www.hackdesign.org/toolkit/dora), [Product Hunt](https://www.producthunt.com/posts/dora-ai-alpha)). | Scroll-triggered 3D that is part of the layout, not an embed. | A general-purpose builder aimed at agencies. |
| **Reactive Resume** ([GitHub](https://github.com/AmruthPillai/Reactive-Resume)) | **\[V\]** MIT licensed, self-hostable, Postgres-backed; exports PDF, JSON and DOCX; shareable links; AI via OpenAI, Gemini or Claude; JSON Resume import; v5.3.0 added local in-browser PDF import without any AI provider, and replaced an opaque resume "score" with deterministic, evidence-backed ATS feedback ([release notes](https://github.com/reactive-resume/app/releases)). Stack: TanStack Start on React 19 and Vite. | Data ownership, JSON Resume compatibility, deterministic checks instead of fake scores, local PDF parsing before any AI call. | Nothing. Study it closely. Do not fork it: our product is a different shape. |
| **Vercel** ([vercel.com](https://vercel.com/)) | **\[B\]** Marketing site is a widely admired dark, restrained reference. **\[V\]** Hobby plan is non-commercial only. | Typographic restraint, dark-first polish. | Assuming the free plan covers a commercial product. |
| **Canva** ([canva.com](https://www.canva.com/)) | **\[B\]** Not researched this session. | Template-first onboarding, as a general pattern. | Treat any specific claim about Canva as unverified. |
| **GitHub profile READMEs** | **\[B\]** Not researched this session. | Developers already expect their GitHub identity to be the anchor. | Unverified. |
| **Read.cv** | **\[V\]** Wound down 16 May 2025; had launched "Sites" with `.cv` domains, and offered data export during wind-down. | Its quiet, typographic profile design. | Building a network effect business with no durable revenue. |
| **Bento.me** | **\[V\]** Shut down 13 Feb 2026. One review says it offered no monetization, no custom domains and only basic view counts ([brandID](https://brandid.app/reviews/bento/)). Its resizable-block grid was its signature. | The bento grid as an *editor* layout idea. | Free with no business model; a page you cannot take with you. |

### 2.2 Visual reference sites for the design team

These are inspiration only; do not copy layouts or branding.

- [Framer homepage](https://www.framer.com/): how a premium builder presents its own editor UI inside the page **\[V\]**
- [Spline 3D websites](https://spline.design/solutions/3d-websites): what interactive 3D looks like in marketing context **\[V\]**
- [Bruno Simon's portfolio](https://bruno-simon.com/): the best-known Three.js portfolio; shows what extreme 3D costs and delivers **\[B\]**
- [Linear](https://linear.app/) and [Stripe](https://stripe.com/): dark UI discipline and motion restraint **\[B\]**
- [Awwwards](https://www.awwwards.com/): browse the "3D" and "Portfolio" collections for current trends **\[B\]**
- [React Three Fiber docs](https://r3f.docs.pmnd.rs/) and [drei](https://drei.docs.pmnd.rs/): the library ecosystem we will build on **\[B\]**

---

## 3. Recommended visual design system **\[S\]**

### 3.1 Concept: "Obsidian and Signal"

A dark, matte, almost architectural world lit by one confident accent colour. It avoids the generic purple-gradient "AI product" look. The 3D scenes use dark satin materials with a single emissive accent, so any portfolio feels like one coherent universe.

The platform has two modes, and the contrast between them is the product story:

- **Immersive mode** (dark): the 3D portfolio.
- **Recruiter mode** (light, paper-like, print-friendly): the same content as a fast, scannable document.

### 3.2 Colour tokens (starting point, tune visually)

| Token | Value | Use |
| --- | --- | --- |
| `--bg` | `#07080B` | App and landing background |
| `--surface-1` | `#0E1117` | Cards, panels |
| `--surface-2` | `#151A23` | Raised elements, inputs |
| `--border` | `rgba(255,255,255,0.08)` | Hairlines |
| `--text` | `#E8EAF0` | Primary text |
| `--text-muted` | `#8A93A6` | Secondary text |
| `--signal` | `#C6F24E` | Primary accent, CTAs, key 3D emissive |
| `--signal-ink` | `#0B1200` | Text on `--signal` |
| `--cool` | `#7C9CFF` | Data visualisation, links, secondary 3D light |
| `--danger` / `--warn` / `--ok` | `#FF6B6B` / `#FFB454` / `#4FE3A1` | Status |
| Recruiter mode `--paper` / `--ink` | `#FAFAF7` / `#14161A` | Light, ATS-friendly view |

All text and interactive colours must meet WCAG AA contrast. Verify with a contrast checker in the first design review.

### 3.3 Typography **\[S\]**

- **Interface and body:** Geist Sans or Inter. **Code and data:** Geist Mono. **Editorial accent** (hero words, quotes): Instrument Serif italic. Check each font's licence before shipping; I believe all three are open-licensed **\[B\]**.
- Scale: 12 / 14 / 16 / 20 / 28 / 40 / 64 / 96 px, with fluid `clamp()` for headings. Tight tracking on display sizes.
- Self-host fonts, subset them, and use `font-display: swap`.

### 3.4 Surfaces, glass and depth

- Glassmorphism only on **floating layers** (menus, command palette, cards hovering over the 3D scene). Backdrop blur is expensive on low-end devices; never use it on large static areas.
- Prefer 1px hairline borders plus a very subtle inner highlight over heavy shadows.
- Radius scale: 6 / 10 / 16 / 24.

### 3.5 Motion principles

- Durations: 120 ms (hover), 220 ms (state change), 420 ms (layout), 700 ms+ only for hero storytelling.
- One easing family: `cubic-bezier(0.22, 1, 0.36, 1)` for entrances, a spring for draggable things.
- Framer Motion for UI and page transitions; `useFrame` (R3F) for the 3D scene. Do not animate the same property with both.
- **`prefers-reduced-motion` is a first-class mode**: the scroll story becomes a static sequence, and the 3D scene goes still.
- Page transitions use shared-element animation only where it explains navigation (card to editor), never as decoration.

### 3.6 3D art direction

- Matte obsidian geometry, one emissive accent, soft volumetric-style gradients faked with cheap sprites, subtle bloom on capable devices only.
- No stock floating spheres or generic "AI brain" imagery. Geometry should come from **the user's own data** (see section 8).
- Three quality tiers (high / medium / low) chosen automatically, with a manual override.

### 3.7 Core components to design first

Top bar with command palette (⌘K), sidebar nav, resume-parse review table with provenance highlights, section cards, template picker with live previews, device-frame preview, publish dialog, and a 3D-quality toggle.

---

## 4. Landing page strategy **\[S\]**

### 4.1 Message

**Recommended headline:** *Your career, rendered.*\
**Subheadline:** *Upload a resume. Connect GitHub. Get a 3D portfolio recruiters can read in 30 seconds, and take it with you wherever you go.*

Alternates to A/B test later: "A portfolio that proves it." / "Don't send a PDF. Send a place."

### 4.2 Navigation

Left: logo. Centre: Templates · How it works · Pricing · Docs. Right: Sign in (text) and **Build my portfolio** (filled `--signal` button). The nav is transparent over the hero and gains a glass background after 24 px of scroll.

### 4.3 Hero

- **Layout:** headline and subheadline left-aligned on the left 5/12; the 3D scene occupies the right 7/12 and bleeds behind the headline edge. On mobile the scene sits above the headline at reduced height.
- **CTAs:** primary **"Upload your resume, free"**; secondary **"See a live example"**. Beneath: *No card. Export everything, any time.*
- **3D concept, "the page that becomes a place":** a translucent resume sheet floats in the scene. As the user scrolls the first screen, the sheet dissolves into points of light that re-form into a constellation of project nodes and a path through them: the same data, now spatial. A small toggle labelled **Recruiter view** sits near the scene. Pressing it collapses the 3D scene into the clean light-mode document. This one control demonstrates the product's entire thesis.
- **Budget:** one Canvas, under roughly 40k triangles, at most about 5k instanced particles, DPR capped at 1.5 on mobile. Under 2 MB of 3D assets, compressed. A pre-rendered poster image loads first, and low-end or reduced-motion devices keep the poster.

### 4.4 Sections, in order

1. **Hero** (above).
2. **Trust strip:** formats and sources we really support (PDF, DOCX, GitHub, JSON Resume). No fake customer logos. Add real ones only when they exist.
3. **Resume to portfolio:** a pinned, scroll-driven demo using a real sample resume.
4. **Recruiter mode:** side-by-side 3D and 2D of the same profile, with a stopwatch gimmick ("time to find the candidate's best project").
5. **Evidence-bound AI:** a mock of the parse-review screen where every generated sentence has a hover-highlight pointing to its source line. This is the anti-generic-AI proof.
6. **Template gallery:** 3 to 6 live, lazily loaded previews. Click opens a full-screen demo.
7. **How it works:** three steps. *Import → Review → Publish.* Each with a looping 6-second capture.
8. **For you:** tabs for Students, Developers, Designers, Job seekers, each showing a different 3D scene and its own sample copy.
9. **Own your work:** a short section on export (static site ZIP, JSON Resume, PDF/DOCX). Reference the industry's shutdowns without naming competitors unkindly.
10. **Pricing:** see below.
11. **FAQ:** data use, AI use, custom domains, "will I be locked in?", accessibility.
12. **Final CTA** and **footer.**

### 4.5 Footer

Product (Templates, Pricing, Changelog) · Resources (Docs, Export format, Status) · Company (About, Contact) · Legal (Privacy, Terms, Cookie policy, Data processing) · small line: *Made with the same engine you'll publish with.*

### 4.6 Pricing strategy (hypotheses to test, not verified benchmarks)

| Plan | Price (hypothesis) | Includes |
| --- | --- | --- |
| **Free** | $0 | 1 portfolio on a subdomain, 2 templates, resume import, recruiter mode, PDF export, small "Made with" badge, a monthly AI-assist allowance, full data export |
| **Pro** | about $8 to $12 per month, or annual discount | Unlimited portfolios, all templates, custom domain, no badge, analytics, job-tailored views, larger AI allowance, password-protected links |
| **Student** | Free Pro features via verified student email (suggestion) | Seeds the student segment cheaply |
| **Teams / Campus** (V3) | Per seat | Career-services dashboards |

Principles: **full export is free on every plan** (the anti-Bento promise); **AI is metered by cost-per-use, never "unlimited"**; a free plan must be useful but must not carry hosting cost you cannot afford. Regional pricing is worth considering later.

---

## 5. Dashboard wireframe description **\[S\]**

### 5.1 Shell

Dark app shell: a 240 px collapsible sidebar on the left, a top bar with a command palette (⌘K) and account menu, and a content area with a 1200 px max width. On mobile the sidebar becomes a bottom tab bar with five items.

### 5.2 Navigation, and one deliberate change to your list

You asked for eight areas. I recommend **six destinations plus one flow**, because "AI Portfolio Generator" as a standing page invites generic prompting. It is better as a guided flow that starts from real data.

| Nav item | Purpose |
| --- | --- |
| **Overview** | What needs attention: unfinished profile sections, unreviewed parse results, publish status, a health checklist, recent activity |
| **Portfolios** | Cards for each portfolio with live thumbnail, status (Draft / Published / Has unpublished changes), URL, quick actions (Edit, Preview, Share, Duplicate) |
| **Career Profile** (your "Resume Studio") | The single source of truth: experience, education, projects, skills, links, evidence. Import, review, export resume PDF/DOCX/JSON |
| **Templates** | Gallery with live previews, filter by role (student, developer, designer) and by 3D intensity (Light, Standard, Cinematic) |
| **Analytics** | Views, referrers, per-link views, engagement with sections (V2) |
| **Settings** | Account, domains, integrations (GitHub), data export, delete account, billing |
| *Flow:* **New portfolio** | A wizard, not a page: Import → Review → Choose template → Generate → Edit. Opened from Overview or Portfolios |

### 5.3 Overview layout

- **Top row:** greeting and a single primary action that changes with state ("Finish reviewing your imported resume", then "Publish", then "Create a version for a job").
- **Left column (2/3):** portfolio card(s) with thumbnail and status; below it a **Profile completeness** panel listing concrete gaps ("3 projects have no outcome", "No link on project X").
- **Right column (1/3):** a checklist titled *Ready for recruiters*, covering quality checks we can compute deterministically (broken links, missing alt text, page weight, contact method present).
- Empty state is a single large drop zone: *Drop your resume (PDF or DOCX)*, with *or start from scratch* beneath.

### 5.4 Career Profile (Resume Studio) layout

Two panes. Left: section list (Basics, Experience, Education, Projects, Skills, Links, Awards). Right: the active section's form. A third collapsible pane shows a live ATS-style resume preview. Every field shows a small **source chip** (Imported, Typed, GitHub, AI-suggested and accepted). This is the foundation of the evidence model.

---

## 6. Portfolio editor wireframe description **\[S\]**

### 6.1 Layout

Three panes plus a bar:

- **Left, Structure (280 px):** drag-to-reorder section tree (Hero, About, Projects, Experience, Skills, Contact, plus template-specific scenes). Each row has a visibility toggle. An **Add section** button opens a small catalogue.
- **Centre, Live preview:** the real renderer in an isolated frame. Controls above it: device (Desktop / Tablet / Phone), **Immersive ⇄ Recruiter** toggle, **3D quality** (Auto / High / Low), zoom.
- **Right, Inspector (320 px):** tabs for **Content**, **Style**, **Scene**, **SEO and share**.
- **Bottom bar:** Undo/Redo, autosave indicator, Version history, and the primary **Publish** button.

### 6.2 What users can and cannot change

This is the central complexity decision. **Users do not edit 3D freely.** They choose among curated, performance-tested scene variants and tune a small set of parameters:

- Palette preset (a few signal colours on the obsidian base)
- Scene variant (e.g. Constellation, Gallery, Path)
- Density and motion intensity
- Camera behaviour (guided scroll / free orbit / fixed)
- Section order, content, and per-project media

The payoff: every portfolio hits the performance budget, stays accessible, and still looks designed. A free-form 3D editor would double the scope and produce slow, ugly sites.

### 6.3 AI inside the editor

- Select any text and press **Improve**. The result appears as a **diff** with source highlights. Accept, edit or reject.
- **Ask me questions:** for a thin project entry, the AI asks three targeted questions (what was the goal, your specific role, any measurable result) and turns the answers into copy. It never fills gaps with invented detail.
- **Check this:** a panel of deterministic lints (links resolve, images have alt text, headline length, reading level) plus optional AI feedback labelled as opinion.

### 6.4 Live editing mechanics **\[S\]**

The editor and renderer communicate by `postMessage` with the portfolio JSON, so typing updates the preview instantly without a server round-trip. Autosave writes to a draft; **Publish** creates an immutable snapshot (see section 11). "Live portfolio editing" in the sense of a visitor-visible instant edit is **not** recommended: publishing should be a deliberate act.

---

## 7. Feature prioritization

Principle: ship the smallest set that proves the core claim, *a resume becomes a trustworthy, fast portfolio in minutes*. Everything else waits.

### 7.1 MVP (aim for a first publishable product)

| Area | Included | Notes |
| --- | --- | --- |
| Accounts | Email sign-in and GitHub OAuth | GitHub also seeds project import |
| Career Profile | Full structured editor, validated against one schema | Everything else depends on it |
| Import | PDF and DOCX resume upload, parse, **review screen** | A LinkedIn PDF is just a PDF, so this covers "LinkedIn import" without touching LinkedIn's API |
| GitHub | Read-only import of the user's public repos, languages, README | Minimal OAuth scopes |
| Templates | **One flagship 3D template** (Constellation) plus **Recruiter mode** (2D) from the same renderer | Quality over template count |
| AI | Parse-to-structure, bullet improvement, project description from user answers, all with provenance | Provider abstraction from day one |
| Editor | Structure/preview/inspector layout, curated scene options, autosave | No free-form 3D |
| Publish | One-click publish to a subdomain, shareable link, SEO basics (title, description, OG image, sitemap, structured data) | Pre-rendered static output |
| Export | Resume PDF (ATS-safe, single column) and JSON Resume-compatible JSON | The portability promise starts here |
| Quality | Performance budget enforced in CI, accessibility pass, reduced-motion support | See section 12 |

### 7.2 V2 (retention and revenue)

- Custom domains with automatic TLS (needs careful DNS UX and verification)
- Privacy-friendly analytics: views, referrers, per-link views, no third-party cookies
- **Job-tailored views:** paste a job description, get a reordered Recruiter-mode link and resume variant built only from existing content
- Two more templates (Designer gallery, Student journey)
- DOCX export and **full static-site ZIP export**
- GitHub sync with suggestions ("3 new repos, add them?")
- Portfolio health checks and version history UI
- Pro billing
- Project screenshots captured from live URLs

### 7.3 V3 (scale and ecosystem)

- Team and campus accounts for career services
- Community or paid template marketplace with a scene SDK
- Mentor feedback and comments
- Public read-only API and webhooks
- Social-share clips (a short looping capture of the user's scene)
- Cover-letter and interview-prep tools, only if the data shows demand

### 7.4 Deliberately rejected or deferred **\[S\]**

| Idea | Decision | Reason |
| --- | --- | --- |
| Scraping LinkedIn | **Never** | Against its terms and legally risky; use uploads instead |
| Free-form 3D editor | Rejected | Spline owns it; kills performance and consistency |
| Real-time multi-user editing | Deferred indefinitely | Large cost, tiny benefit for a one-person profile |
| Built-in blog or CMS | Deferred | Link out; scope trap |
| Recruiter marketplace or job board | Separate product | A two-sided network is a different business |
| AI-generated headshots or fake testimonials | Rejected | Undermines the evidence promise |
| Dozens of templates at launch | Rejected | Three excellent ones beat thirty mediocre ones |

---

## 8. Unique product features and competitive differentiation

### 8.1 Signature features **\[S\]**

1. **Career Profile as a living graph.** One structured source feeds the 3D site, Recruiter mode, ATS resume, JSON export and, later, tailored views.
2. **Evidence-bound AI ("claims ledger").** Every sentence the AI writes is linked to a source field, a repo, a URL or a user answer. Sentences with no source are marked *unsupported* and cannot be published without the user confirming them. This directly attacks the "generic AI text" problem.
3. **Recruiter mode by default for sharing.** The link you send to a hiring manager can open the fast document first, with a visible "Explore in 3D" button. The 3D link is for the open web and for people who want it.
4. **DOM-mirrored 3D.** Behind every 3D scene sits a real semantic HTML structure (links, headings, lists). Screen readers, search engines and keyboard users get a complete page. The 3D is a view of that page, not a replacement.
5. **Data-driven scenes.** The geometry of the scene comes from the user's actual data, so no two portfolios look alike (details below).
6. **Leave-any-time export.** JSON Resume-compatible data, PDF, and in V2 a standalone static site.

### 8.2 The five questions you asked

**1. Why choose this over Framer or Wix?**\
Honest answer: *not* if you want total design freedom for an arbitrary site; Framer is built for that and has a deep AI and CMS feature set **\[V\]**. Choose this platform when the goal is a *job-search outcome*: you get a credible portfolio in minutes from a resume, a recruiter-readable version, an ATS-safe resume from the same data, evidence-checked copy, and a guaranteed way out. Wix's AI output has been described as generic **\[V, third-party\]**; ours is constrained by your real data. **\[S\]**

**2. What makes it attractive to each audience?** **\[S\]**

| Audience | What they get that general builders do not |
| --- | --- |
| **Students** | Free Pro features with a student email; templates that work with little experience (projects, coursework, skills); an ATS resume in the same flow; guided questions that draw out project detail |
| **Developers** | GitHub-driven sections, tech stack tied to real repos, README-to-case-study drafts the user confirms, an open-source contributions panel, live-demo and repo links on every project card |
| **Designers** | Case-study layouts, image and video optimization, a gallery scene, password-protected links for NDA work. (Do not claim Figma or Behance integrations until built) |
| **Job seekers** | Tailored views per application, a unique link per application with view tracking, resume health checks, one-click ATS PDF |

**3. What can make the 3D genuinely special?** **\[S\]**

Most 3D portfolios are a floating object and a scroll animation. Differentiators:

- **Scenes built from your data.** *Constellation:* skills become stars sized by evidence (number of projects and repos that used them); hovering a skill lights up the projects behind it. *Path:* the timeline is a route you move along, with roles as landmarks. *Gallery:* projects are rooms or frames sized by importance.
- **3D that does a job.** Navigation, relationships between skills and work, and a sense of progression: things a flat page does less well.
- **Adaptive quality.** The scene measures the device and picks a tier, so a mid-range phone still gets a smooth experience.
- **Accessibility and SEO by design** through the DOM mirror, which almost no 3D portfolio has.
- **Shareable moments** (V2): capture a 6-second loop of your scene for LinkedIn or a README.

**4. How can AI be useful rather than generic?** **\[S\]**

| Feature | How it stays grounded |
| --- | --- |
| Resume parse to structured profile | Local text extraction first; the model only structures; Zod-validated output; the user reviews every field |
| Interview-style gap filling | The AI asks targeted questions; the writing is built from the user's answers |
| Repo-to-case-study | Uses the README, languages, commit timeline and the user's confirmations; shows which source each sentence came from |
| Job-tailored view (V2) | Reorders and selects *existing* content; may rephrase, may not invent; shows a diff |
| Portfolio critic | Deterministic lints (weak verbs, missing metrics, broken links, accessibility) first; optional AI opinion clearly labelled as opinion |
| Cost control | Per-user AI quotas and cost logging from day one |

**5. What brings users back?** **\[S\]**

Be realistic: portfolio tools are used in bursts, during job hunts. Retention comes from reasons to return *between* hunts:

- **A lightweight career journal:** a 30-second monthly prompt ("what did you ship or learn?") that feeds the profile. This is the strongest retention idea here.
- GitHub sync suggestions ("you shipped three repos; want them in your portfolio?").
- **Per-application links** with view notifications, which give job seekers a reason to check in.
- A freshness nudge when the portfolio has not been updated for six months.
- Template and scene updates announced in a public changelog.

---

## 9. User journey: registration to publishing **\[S\]**

Target: **first publish in under five minutes** for a user who has a resume ready.

| Step | Screen | What happens | Success signal |
| --- | --- | --- | --- |
| 1 | Landing | Visitor sees the hero demo, toggles Recruiter view, clicks **Upload your resume, free** | Click-through to sign-up |
| 2 | Sign-up | Email or GitHub. No card. One line on data use | Account created |
| 3 | Intake | Role (student, developer, designer, job seeker) and goal in two taps; this tunes templates and copy | Segment captured |
| 4 | Import | Drag in PDF or DOCX; optionally connect GitHub. Progress states show *Reading, Structuring, Checking* | Parse completes |
| 5 | Review | Split view: original document on the left, extracted fields on the right with confidence flags. User fixes or confirms | Profile marked reviewed |
| 6 | Template | Three live previews, using the user's own data. Choose one | Template selected |
| 7 | Generate | Draft portfolio assembled; weak or empty sections flagged with *Ask me questions* | Draft exists |
| 8 | Edit | Light edits in the editor; toggle Recruiter mode to check both views | At least one edit or accept |
| 9 | Pre-publish check | Deterministic checklist (links, alt text, contact method, performance score) | All blockers cleared |
| 10 | Publish | Choose subdomain; confirm; publish snapshot; confetti-free success screen with share link, QR code, "Copy recruiter link" | Live URL |
| 11 | After | Prompt to download ATS resume, connect a domain (V2), set up a tailored view (V2) | Return visit within 7 days |

Failure paths to design explicitly: a scanned PDF with no text (clear message and manual-entry fallback), a parse that returns low-confidence fields, an AI quota hit, a GitHub token revoked, a subdomain already taken.

---

## 10. Recommended technology architecture

### 10.1 Guiding decisions **\[S\]**

1. **Two surfaces, two delivery models.** The *app* (dashboard, editor) is a Vite SPA. *Published portfolios* are pre-rendered static HTML plus a lazily loaded 3D layer. Mixing them is how 3D portfolios end up with poor SEO and slow first paint.
2. **One renderer, many outputs.** A single `renderer` package turns a portfolio snapshot into: Recruiter-mode HTML, the DOM-mirrored 3D page, OG images and print CSS for the PDF.
3. **One schema, validated everywhere.** A Zod schema package is the contract between import, editor, AI, renderer, exports and database.
4. **Provider-agnostic AI and portable infrastructure.** Nothing in the product should require a specific vendor to run locally.

### 10.2 Repository layout (pnpm workspaces)

| Package | Responsibility |
| --- | --- |
| `apps/web` | Vite, React, TypeScript (strict), Tailwind, Framer Motion. Landing, dashboard, editor |
| `apps/api` | Hono (TypeScript) HTTP API and job workers. Runs on Node locally, portable to edge runtimes |
| `packages/schema` | Zod schemas: Career Profile, Portfolio document, JSON Resume mapper, schema migrations |
| `packages/renderer` | Templates, static HTML generation, hydration entry, DOM mirror, OG image generation |
| `packages/scenes` | React Three Fiber scenes (Constellation first), quality tiers, procedural geometry |
| `packages/ai` | Provider interface, prompts, structured-output wrappers, provenance, quota hooks, eval harness |
| `packages/exporters` | PDF, DOCX, JSON, static-site ZIP |
| `packages/ui` | Design-system components and tokens |
| `supabase/` or `db/` | Migrations, RLS policies, seed data |

### 10.3 Technology choices and trade-offs

| Layer | Recommendation | Why | Trade-off |
| --- | --- | --- | --- |
| Frontend | React, Vite, TypeScript strict, Tailwind (CSS-variable tokens) | Matches your brief; fast dev loop | Needs a separate pre-render path for published pages (see 10.4) |
| Routing and data | A typed router plus TanStack Query; Zustand for editor state; React Hook Form with Zod | Predictable, testable | More libraries than a meta-framework; accepted |
| Motion | Framer Motion (published today under the package name `motion` **\[B\]**) | UI and transitions | Keep it out of the 3D render loop |
| 3D | Three.js with React Three Fiber and drei; `gltf-transform` for Draco/meshopt/KTX2 in the asset pipeline; `detect-gpu` for tiering | Largest ecosystem **\[B\]** | Check R3F/React version pairing at install time **\[B\]**. Heavy if misused: enforce budgets |
| Backend API | Hono | Small, typed, portable between Node and edge | Fewer batteries than NestJS; fine for this scope |
| Database | **PostgreSQL** | Relational ownership plus `jsonb` documents | Requires discipline on schema versions |
| Auth, storage, RLS | **Supabase run locally through its CLI** (needs Docker, no credit card) | One coherent local stack: Postgres, Auth, Storage, Row Level Security | Vendor coupling is mitigated because the core is Postgres. **Verify current free-plan limits and any project pausing before relying on the hosted free tier** (not checked this session) |
| Alternative backend | Plain Postgres with Drizzle, Better Auth and MinIO (S3-compatible) locally, R2 or S3 in production | Maximum portability | More wiring for an agent to get right in MVP |
| AI | Provider interface with adapters: **Ollama (local, no key)**, Gemini free tier for experiments, a paid no-training provider for production | Free local development; swap later | Local models are weaker at structured extraction; build an eval set to measure it |
| File storage | Supabase Storage locally; Cloudflare R2 or S3 for production | Cheap egress on R2 **\[B\]** | Signed URLs and quotas required |
| Resume parsing | `pdfjs-dist` or `unpdf` for PDF text, `mammoth` for DOCX, then model-based structuring | Local extraction first: no AI needed for text. Reactive Resume made the same move in v5.3 **\[V\]** | Scanned PDFs have no text layer; OCR deferred to V2 |
| PDF export | Playwright (headless Chromium) printing the Recruiter template | Pixel-faithful, one template codebase | Memory-heavy: run as a queued worker with timeouts and concurrency limits |
| DOCX export | `docx` library from the Career Profile | ATS-friendly structure | Separate simple layout, not a copy of the web design |
| Hosting (dev) | Everything on localhost; `*.localhost` for portfolio subdomains **\[B\]** | Zero cost | Test wildcard behaviour on your browsers |
| Hosting (prod) | Cloudflare Workers with static assets for published sites plus a small router Worker; app on the same or on a Node host | Free tier allows commercial use per secondary sources **\[V\]**; **Vercel Hobby does not \[V\]** | Free-tier CPU and request limits apply; recheck at launch |
| Testing | Vitest, Playwright, `axe-core`, Lighthouse CI, `size-limit` | Budgets enforced automatically | CI time |

### 10.4 Publishing pipeline **\[S\]**

1. User presses **Publish**. API validates the draft against the schema and runs the pre-publish checks.
2. A **publish job** loads the draft, writes an immutable `portfolio_snapshot`, and calls the renderer.
3. The renderer emits: `index.html` (Recruiter content, DOM mirror, metadata, JSON-LD), a small hydration script, a lazy 3D chunk reference, OG image, `sitemap.xml`, `robots.txt`, and an optimized asset manifest.
4. Files upload to object storage under `/{snapshot_id}/`.
5. The router Worker maps `hostname → current snapshot_id` and serves files with long-lived cache headers. Publishing flips one pointer, and rollback flips it back.
6. Visitors get HTML immediately. If the device qualifies and the user opted in, the 3D chunk loads after first paint.

This design makes published sites cheap to host, hard to break, and trivially exportable as a ZIP in V2.

### 10.5 Resume import pipeline **\[S\]**

1. Upload with strict validation (size, page count, magic bytes, MIME).
2. Store file privately; compute SHA-256; reuse a cached parse if seen before.
3. Extract text locally. If no text layer: show *"This looks like a scanned document"* and offer manual entry.
4. Send extracted text to the model with a schema-constrained prompt; each field must return a **source span** (the exact text it came from) and a confidence.
5. Validate with Zod; reject or repair invalid output; never trust free text.
6. Deterministic post-checks: email and URL syntax, date ordering, duplicate entries.
7. Present the **review screen**. Nothing reaches the Career Profile until the user confirms.
8. Evaluate with a fixed fixture set of synthetic resumes (varied layouts, languages, one-column and two-column) and track field-level accuracy over time.

---

## 11. Database architecture **\[S\]**

### 11.1 Design principles

- **Relational for ownership, publishing, billing and analytics; `jsonb` for documents.** The Career Profile and the portfolio document are single validated JSON documents with a `schema_version`, not thirty normalized tables.
- **Published data is immutable.** A published snapshot never changes; edits create new snapshots.
- **Row Level Security on every user-owned table.** Tests prove user A cannot read user B's rows.
- **Provenance lives inside the document.** Each generated or imported field carries `provenance: [{ source, ref, span, accepted_at }]`.

### 11.2 Tables

| Table | Key columns | Notes |
| --- | --- | --- |
| `profiles` | `user_id` (PK, from auth), `handle`, `display_name`, `plan`, `locale`, `created_at` | Extends the auth user |
| `career_profiles` | `id`, `user_id`, `doc jsonb`, `schema_version`, `reviewed_at`, `updated_at` | One per user in MVP; schema allows more later |
| `career_profile_revisions` | `id`, `career_profile_id`, `doc jsonb`, `source` (import, edit, ai, github), `created_at` | Undo and audit |
| `source_documents` | `id`, `user_id`, `storage_path`, `kind`, `sha256`, `status`, `parse_result jsonb`, `error`, `created_at` | Uploaded resumes; short retention for raw files is a privacy win |
| `integrations` | `id`, `user_id`, `provider`, `external_id`, `token_encrypted`, `scopes`, `last_synced_at` | GitHub first |
| `templates` | `id`, `key`, `name`, `version`, `kind` (3d, 2d), `config_schema jsonb`, `min_plan`, `is_active` | Template config validated by JSON schema |
| `portfolios` | `id`, `user_id`, `career_profile_id`, `title`, `subdomain` (unique), `template_id`, `draft_doc jsonb`, `settings jsonb`, `status`, `current_snapshot_id` | Draft lives here |
| `portfolio_snapshots` | `id`, `portfolio_id`, `version`, `doc jsonb`, `render_manifest jsonb`, `created_at`, `published_at` | **Immutable** |
| `share_links` | `id`, `portfolio_id`, `token_hash`, `mode` (recruiter, immersive), `label`, `tailored_view_id`, `password_hash`, `expires_at`, `revoked_at` | Store only the hash of the token |
| `assets` | `id`, `user_id`, `storage_path`, `mime`, `bytes`, `width`, `height`, `alt_text`, `sha256` | Re-encoded images, EXIF stripped |
| `ai_runs` | `id`, `user_id`, `kind`, `provider`, `model`, `input_tokens`, `output_tokens`, `cost_micros`, `accepted`, `created_at` | **No raw prompts stored by default**; powers quotas and quality metrics |
| `subscriptions` | `user_id`, `plan`, `provider_customer_id`, `status`, `current_period_end` | V2 |
| `tailored_views` (V2) | `id`, `portfolio_id`, `job_title`, `company`, `jd_hash`, `selection jsonb` | Stores selection, not the full job text, if you want to minimize data |
| `domains` (V2) | `id`, `portfolio_id`, `hostname` (unique), `verification_token`, `status`, `tls_status` |  |
| `analytics_daily` (V2) | `portfolio_id`, `date`, `views`, `approx_uniques`, `referrers jsonb`, `link_views jsonb` | Aggregated only; raw events short-lived |
| `audit_log` | `id`, `user_id`, `action`, `target`, `at`, `meta jsonb` | Sensitive actions |

### 11.3 Indexes and operations

Index `portfolios(subdomain)`, `share_links(token_hash)`, `domains(hostname)`, `source_documents(user_id, sha256)`, and `ai_runs(user_id, created_at)`. Use soft deletion with a scheduled hard-delete job so account deletion is real and timely. Provide a one-click full export that mirrors the schema.

---

## 12. Performance and security recommendations

### 12.1 Performance budgets **\[S\]** (starting targets; adjust after measuring)

| Metric | Target |
| --- | --- |
| Recruiter mode, mid-range phone on 4G | LCP under 2.0 s, CLS under 0.1, INP under 200 ms; Lighthouse performance 90 or higher |
| JavaScript before 3D loads | Under about 100 KB gzipped for a published page (Recruiter mode should be nearly zero JS) |
| 3D chunk (three, R3F, scene code) | Under about 500 KB gzipped, loaded only after first paint |
| 3D assets | Under about 3 MB compressed total; MVP scenes are **procedural** (no model files at all) |
| Frame rate | At least 50 fps on a mid-tier device; auto-downgrade tier if below about 40 fps for 2 seconds |
| Rendering | One Canvas per page, instanced meshes, `frameloop="demand"` for static moments, DPR cap, pause when tab hidden or scene off-screen |

Enforce in CI: bundle-size gates, Lighthouse CI on three sample portfolios, and a Playwright smoke test that loads each template at "low" quality.

### 12.2 Accessibility **\[S\]**

Semantic HTML mirror for every scene; full keyboard navigation; visible focus states; `prefers-reduced-motion` honoured; captions or transcripts for any narrated media; skip-to-content link; test with a screen reader before launch.

### 12.3 Security **\[S\]**

| Risk | Mitigation |
| --- | --- |
| **User content on your domain** (XSS, cookie theft) | Serve portfolios from a **separate registrable domain** from the app; scope cookies to the app only; strict Content-Security-Policy; no user-supplied JavaScript; no raw HTML; custom CSS disallowed in MVP |
| **Malicious uploads** | Size and page limits, magic-byte checks, parse in a worker with timeouts and low privileges, re-encode images, strip EXIF location data, sanitize or reject SVG |
| **Prompt injection through resume text** | Treat all uploaded text as data. Models get no tools and no network access in extraction. Output must pass schema validation. Never auto-follow links found in resumes. Separate system instructions from user text |
| **AI cost abuse** | Per-user quotas, rate limits, hard monthly spend ceiling, anomaly alerts |
| **Privacy of resumes** | Data minimization; delete raw uploads after parsing by default; no training on user data; use paid-tier or local models for real data; clear disclosure in plain language |
| **Auth and sessions** | HttpOnly, Secure, SameSite cookies; short-lived tokens; rate-limit and lock out guessing; 2FA later |
| **OAuth (GitHub)** | Request the smallest read-only scopes; avoid broad repository scopes; encrypt stored tokens; allow one-click disconnect |
| **Multi-tenant isolation** | Row Level Security with automated tests; per-request ownership checks in the API as a second layer |
| **SSRF (V2 screenshot capture)** | Fetch through a sandbox, block private and link-local IP ranges, enforce timeouts and size caps |
| **Share links** | Random tokens, store hashes, support expiry, revocation and password protection |
| **Subdomain abuse** | Reserved-word list, rate limits on claims, report-abuse form, takedown process |
| **Supply chain** | Lockfile, pinned versions, automated dependency updates, audit in CI, minimal install scripts |
| **Secrets** | Server-side only; `.env` never committed; separate dev and prod keys |
| **Misleading badges** | Never display "verified" for something we have not verified. "GitHub linked" is accurate; "identity verified" is not |
| **Compliance** | Export and deletion endpoints from day one; a privacy policy that matches reality; honour GDPR and similar regional data-protection laws |
| **LinkedIn** | No scraping. Accept user-uploaded PDF or official data export only **\[V\]** (see Executive summary item 3) |

---

## 13. Implementation roadmap for Google Antigravity

### 13.1 How to work with Antigravity **\[V where marked\]**

- Antigravity is Google's agent-first development environment; agents plan, write code, run a terminal and verify in a browser **\[V\]** ([Google codelab](https://codelabs.developers.google.com/autonomous-ai-developer-pipelines-antigravity), [community handbook](https://github.com/hamodywe/antigravity-mastery-handbook)). It exists as a desktop app, an IDE (VS Code based) and a CLI **\[V, via a third-party guide\]** ([guide](https://flaviocopes.com/antigravity.md)).
- Persistent instructions: a project-root `AGENTS.md` (also read by Cursor, Claude Code and Codex); a `GEMINI.md` that is Antigravity-only and takes precedence; `.agents/` folders for rules, skills and workflows (slash commands) **\[V\]** ([CoinGecko integration docs](https://docs.coingecko.com/docs/ai-agent-hub/antigravity.md), codelab above). Because tooling changes quickly, recheck the current file conventions inside the product before you set up.
- Agents typically produce an `implementation_plan.md` before coding and a `walkthrough.md` after **\[V, via third-party handbook\]**. **\[S\]** Use that: *review the plan before any code is written*.

**Working rules to put in `AGENTS.md` (content, not code) \[S\]:**

1. This document is the source of truth; link it. Where the agent disagrees, it must raise the question instead of silently deviating.
2. Stack and package layout exactly as section 10. No new dependencies without a one-line justification in the plan.
3. One vertical slice per task. Small commits. Each task ends with: typecheck, lint, unit tests, and for UI work a browser check with a screenshot.
4. Never commit secrets. Never call a paid API in tests; use fixtures and mocks.
5. Every user-facing generated text must carry provenance (section 8).
6. Performance and accessibility budgets in section 12 are failing tests, not suggestions.
7. Use synthetic resumes only. Never put real personal data in fixtures.

### 13.2 Phases

Size key: **S** small, **M** medium, **L** large. Do not skip the "Done when" checks.

| Phase | Goal | Deliverables | Done when | Size |
| --- | --- | --- | --- | --- |
| **0. Foundations** | A repo any agent can work in safely | pnpm monorepo; strict TypeScript; lint; format; CI; design tokens; local Docker stack (Postgres, auth, storage); seed script; **10 synthetic resume fixtures**; short ADR notes | One command boots everything locally; CI is green | M |
| **1. Schema and auth** | The contract exists | `packages/schema` (Career Profile, Portfolio doc, JSON Resume mapper); email and GitHub sign-in; profile row; RLS policies with tests | Cross-user access tests fail as expected; schema round-trips JSON Resume | M |
| **2. App shell and Career Profile** | The source of truth is editable | Dashboard shell, command palette, Career Profile forms, revisions, source chips, JSON export | A user can build a full profile by hand and export valid JSON | M |
| **3. Import pipeline** | Resume to structured data | Upload, validation, local text extraction, model structuring with spans, **review screen**, eval harness over fixtures | Field-level accuracy reported over fixtures; scanned-PDF fallback works; nothing saved before confirmation | L |
| **4. Renderer and Recruiter mode** | Prove the static pipeline in 2D first | `packages/renderer`; Recruiter template; static HTML output; SEO metadata; ATS PDF export; print CSS | Lighthouse 90+ on three fixtures; PDF parses cleanly in a plain-text extractor | L |
| **5. 3D Constellation** | The signature experience | `packages/scenes`; procedural Constellation; DOM mirror; quality tiers; reduced-motion; lazy loading; CI budgets | Meets section 12 budgets; works with keyboard only; falls back to Recruiter mode on failure | L |
| **6. Editor** | Make it theirs | Structure/preview/inspector layout; `postMessage` live preview; curated scene options; autosave; immutable snapshots | Edits reflect instantly; draft vs snapshot behaviour is correct; undo works | L |
| **7. Evidence-bound AI** | The differentiator | Provider interface with Ollama and one hosted adapter; improve, ask-questions and repo-to-case-study; provenance and claims ledger; quotas and cost logging; eval set | Unsupported claims are flagged and block publish until confirmed; quotas enforced; cost per action logged | L |
| **8. Publish and share** | Go live | Subdomain serving, share links (recruiter and immersive), OG image generation, sitemap, JSON-LD, pre-publish checklist, rollback | Publish, rollback and revoke all work locally and on a staging host | M |
| **9. Landing page and onboarding** | Tell the story | Cinematic hero (reuses scenes), scroll demo, template gallery, pricing page, intake flow | Landing meets its own performance budget on mobile | L |
| **10. Hardening and beta** | Safe to invite people | Accessibility audit, security review against section 12.3, load test of publish and PDF queues, privacy policy, export and delete flows, error monitoring | No open high-severity items; a small closed beta can run | M |

### 13.3 After MVP (V2 order of work) **\[S\]**

Pro billing (use the payment provider's test mode while developing), analytics, custom domains, job-tailored views, DOCX and static-ZIP export, GitHub sync, two more templates, project screenshots, health checks.

### 13.4 Definition of done for every task

Plan reviewed; tests added or updated; typecheck, lint and tests green; budgets unchanged or improved; accessibility checks pass; the agent's walkthrough lists what changed and what was verified in the browser.

---

## 14. Decisions and questions for you

1. **Who is the first user?** Students, developers, or designers. The flagship template and copy should serve one first. My lean: developers, because GitHub gives you verifiable evidence and a clear signal. **\[S\]**
2. **Will you open-source any of it?** Reactive Resume's open-source model **\[V\]** shows an appetite for ownership and privacy, but it changes the business model.
3. **Who makes 3D assets?** MVP avoids the question with procedural scenes. Later templates may need an artist or licensed models.
4. **Product name and domain**, including a separate domain for published portfolios (section 12.3).
5. **When do you start charging?** I would launch free, then add Pro once publishing is reliable.
6. **Where will you find real users to test with?** Beta with 20 to 30 job seekers beats any amount of internal opinion.

---

## 15. What I did not verify, and sources

### Not verified (treat as open items)

- Competitor **pricing**: I did not collect it, so none is claimed.
- Details of **Wix, Webflow and Dora** rest on third-party reviews and aggregator pages, not on their own documentation.
- **Canva, GitHub profiles and Vercel's product features** (beyond the Hobby-plan terms) were not researched.
- Free-tier limits and any pausing or throttling rules for **Supabase and Cloudflare** must be rechecked at build time.
- Gemini free-tier request limits change often; one Google page said 250 requests a day and 10 per minute for an unpaid Flash model, but confirm in AI Studio **\[V, may be stale\]**.
- Font licences, package version pairings and `*.localhost` behaviour are from background knowledge **\[B\]**.

### Sources used

- Read.cv wind-down: [TechCrunch](https://techcrunch.com/2025/01/17/perplexity-acquires-read-cv-a-social-media-platform-for-professionals/), [Neowin](https://www.neowin.net/amp/readcv-announces-acquisition-by-perplexity-as-it-begins-winding-down-operations/), [IndieWeb wiki](https://indieweb.org/Read.cv)
- Bento.me shutdown: [AlternativeTo](https://alternativeto.net/news/2025/12/bento-to-shut-down-in-2026-as-linktree-takes-over-and-offers-migration-path), [brandID](https://brandid.app/reviews/bento/), [own.page](https://own.page/blog/bento-alternatives)
- Framer AI: [framer.com/wireframer](https://www.framer.com/wireframer/), [Workshop update](https://www.framer.com/updates/workshop), [BusinessWire release](https://www.businesswire.com/news/home/20250521574932/en), [Sacra](https://sacra.com/c/framer)
- Wix and Webflow: [aThemes comparison](https://athemes.com/?p=2264394), [Website Builder Expert](https://www.websitebuilderexpert.com/website-builders/wix-studio-vs-webflow/), [Zapier](https://www.zapier.com/blog/webflow-vs-wix)
- Spline: [spline.design/solutions/3d-websites](https://spline.design/solutions/3d-websites)
- Dora: [Hack Design](https://www.hackdesign.org/toolkit/dora), [Product Hunt](https://www.producthunt.com/posts/dora-ai-alpha), [AlternativeTo](https://alternativeto.net/software/dora-ai/about)
- Reactive Resume: [GitHub](https://github.com/AmruthPillai/Reactive-Resume), [releases](https://github.com/reactive-resume/app/releases)
- LinkedIn: [Sign In with LinkedIn using OpenID Connect](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2), [available permissions](https://learn.microsoft.com/zh-tw/linkedin/shared/authentication/getting-access)
- Gemini API: [pricing](https://ai.google.dev/gemini-api/docs/pricing), [billing](https://ai.google.dev/gemini-api/docs/billing), [Google free AI tools](https://cloud.google.com/use-cases/free-ai-tools)
- Hosting: [Vercel Hobby plan](https://vercel.com/docs/plans/hobby), [Vercel fair use](https://vercel.com/docs/limits/fair-use-guidelines.md), [free-tier comparison](https://flaviocopes.com/hosting-free-tiers/), [Cloudflare Pages vs alternatives](https://developer.puter.com/blog/cloudflare-pages-alternatives/)
- Antigravity: [Google codelab](https://codelabs.developers.google.com/autonomous-ai-developer-pipelines-antigravity), [community handbook](https://github.com/hamodywe/antigravity-mastery-handbook), [guide](https://flaviocopes.com/antigravity.md), [rules file locations](https://docs.coingecko.com/docs/ai-agent-hub/antigravity.md)
