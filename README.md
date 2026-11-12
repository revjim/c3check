# c3check

Next.js (App Router) + TypeScript + Tailwind. Deployed on Vercel, source on GitHub.
Live at **https://c3check.com**. The `c3check.vercel.app` alias still resolves and
serves the same deployment, but the domain is what the site calls itself.

c3check applies section 3 of the *Citizenship Act* to a family line one
generation at a time and shows which paragraph it thinks applies to each
generation and why. Everything a user enters is processed in the browser; the
server renders pages and nothing else. The rest of this file is about how the
code is laid out. For what the tool does and does not claim, read `/terms`,
`/privacy` and `/sources` on the site, or the files behind them under
`src/app/`.

## Local development

```bash
npm run dev        # http://localhost:3000
npm run typecheck  # next typegen && tsc --noEmit
npm run lint       # eslint
npm test           # vitest run
npm run build      # production build
```

Node version is pinned in `.nvmrc` (22).

`typecheck` runs `next typegen` before `tsc` because the route files use Next's
generated route types (`PageProps<"/[code]">`, `LayoutProps<"/check">`). Those
live under `.next/types/` and do not exist on a fresh checkout until typegen
writes them.

## Deploy pipeline

`git push` -> GitHub -> Vercel builds and deploys automatically.

- Push to `main` -> production deploy.
- Any other branch or PR -> preview deploy with its own URL.
- `.github/workflows/ci.yml` runs typecheck, lint, test and build on every push
  to `main` and on every pull request.

## Verifying a check-in actually shipped

`GET /api/health` reports the commit the running deployment was built from:

```bash
curl https://c3check.com/api/health
# {"ok":true,"commit":"<sha>","branch":"main","env":"production","time":"..."}
```

Locally `commit` and `branch` are `"local"`; Vercel injects the real values at build time.
After a push, poll this endpoint until `commit` matches the SHA you pushed.

## How the codebase is organized

### The shape in one paragraph

There are three layers and one direction of dependency. `src/lib/` is plain
TypeScript: the rules engine, the interview model, the importers and the three
output formats take every input as an argument and never read a clock or touch
I/O; the two stores (`draftStore.ts`, `consent.ts`) are the only files there
that reach `localStorage` or the clock, and `useDraft.ts` is the only one that
imports React. `src/components/` is React that renders what
`src/lib/` computes; almost every component is a switch over JSX with the
decisions made elsewhere. `src/app/` is the App Router: each `page.tsx` is a
Server Component that sets metadata and mounts one client "root" component.
Nothing in `src/lib/` imports from the other two.

There is no database and no API that receives user data. The only server code
that runs per request is the page render itself and the `/api/health` route.
The interview is persisted in the browser's `localStorage`, so "storage" in
this codebase means the store in `src/lib/draftStore.ts`, and nothing else.

### Top level

| Path | What it is |
|---|---|
| `src/app/` | Routes. See below. |
| `src/components/` | React. `interview/` (the step screens), `result/` (the report), `share/` (share codes), plus site chrome and the consent gate. |
| `src/lib/c3/` | The rules engine: section 3 of the Act as data and a classifier that runs it over a chain. |
| `src/lib/gedcom/` | The family-tree importer: tokenizer, parser, path search, place and date heuristics, conversion to a draft. |
| `src/lib/*.ts` | The interview model (`draft.ts`, `interview.ts`), storage (`draftStore.ts`, `useDraft.ts`, `consent.ts`), date entry (`dateEntry.ts`, `precision.ts`), output (`report.ts`, `markdown.ts`, `shareCode.ts`), and constants and registries (`site.ts`, `sources.ts`, `changelog.ts`). |
| `src/*.test.ts` | Three repository-wide invariant tests that walk the source tree rather than test one module. |
| `design/` | The logo source artwork and a note on how `Logo.tsx` and `icon.svg` were traced from it. |
| `public/` | The SVGs that came with `create-next-app`. Nothing under `src/` references them. |
| `LICENSE`, `LICENSE-docs`, `NOTICE`, `COPYRIGHT` | See the licence table at the end of this file. |
| `AGENTS.md`, `CLAUDE.md` | A block that `next dev` writes pointing coding agents at the bundled Next docs. `CLAUDE.md` just includes `AGENTS.md`. |

Config: `next.config.ts` is empty; `postcss.config.mjs` loads Tailwind 4;
`tsconfig.json` is strict with an `@/*` -> `src/*` alias; `vitest.config.mts`
and `eslint.config.mjs` are described under Tests.

### Routes (`src/app/`)

| Route | Renders |
|---|---|
| `/` | Landing page: what the tool does, a link into `/check`, and a `CodeLookup` box for opening a code someone sent you. |
| `/check` | Start a new line or resume a saved one (`CheckEntry`). |
| `/check/interview` | The interview (`InterviewRoot`), wrapped in `<Suspense>` because it reads `useSearchParams`. |
| `/check/import` | Import a GEDCOM file or a c3check markdown download (`ImportRoot`). |
| `/check/lines` | Rename, delete, switch between, fork and compare saved lines (`LinesRoot`). |
| `/check/result` | The report (`ResultRoot`). Reads the line from storage, never from the URL. |
| `/[code]` | A shared result, decoded from the code in the path. |
| `/sources`, `/privacy`, `/terms` | Static prose pages. |
| `/api/health` | The deployment stamp described above. |

Everything under `/check` shares `src/app/check/layout.tsx`, which does two
things once for the subtree: wraps the pages in `ConsentGate`, and sets
`robots: { index: false, follow: true }`, since every page there is a view onto
data that exists only in one browser. `src/app/check/error.tsx` is the error
boundary; besides "try again" it offers to discard the saved draft, because a
draft that crashes the render would otherwise crash it again on reload.

`/[code]` is a single dynamic segment at the site root so that a shared link is
short. The cost is that it catches every unmatched single-segment path, so the
page uses `looksLikeShareCode` to separate `/wp-admin` (a real 404, via
`src/app/not-found.tsx`) from a code with one character wrong (a page that says
so). It sets its own `robots` noindex because the `/check` layout does not reach
a root-level route, and builds Open Graph and Twitter tags from the decoded
code so a link unfurls in the thread it was posted to.

`src/app/layout.tsx` loads Geist via `next/font/google`, sets `metadataBase` to
`SITE_URL` (the `/[code]` route's relative canonical and OG URLs need it), and
renders `Header`, `<main>`, `Footer` and `SiteAnalytics`. `globals.css` defines
the colour tokens on `:root`, overrides them for dark mode, maps them into
Tailwind with `@theme inline`, and carries the one `@media print` block, which
is enough because there are no `dark:` classes anywhere.

### The rules engine (`src/lib/c3/`)

`index.ts` is the public surface. The contract stated at the top of it holds for
the whole directory: pure TypeScript, no React, no I/O, no system clock. Dates
are ISO `YYYY-MM-DD` strings throughout and never `Date` objects, so string
comparison is date comparison and there is no time-zone to slip on.

| Module | Holds |
|---|---|
| `types.ts` | The vocabulary. `Paragraph` is every letter of s. 3(1); `CLASSIFIED_PARAGRAPHS` is the twelve the tool actually assigns (`a b d g k l m n o p q r`). `Person` is what the user describes; `PersonFacts` the eighteen optional facts a rule can ask for; `Status` the per-person answer (`outcome`, `paragraph`, `effectiveDate`, `trace`, `flags`, `assumptions`, `missing`, ...); `ChainResult` the whole line plus a `Headline` about the applicant. `Outcome` is `qualifies`, `fails`, `undetermined`, `stopped` or `incomplete`, and the comments there define each one. |
| `dates.ts` | The comparators and the statutory dates: `ACT_1947`, `NFLD_UNION` (1949-04-01), `ACT_1977`, `AMEND_2009` (C-37), `AMEND_2015` (C-24), `CIF` (2025-12-15, C-3) and `PRESENCE_DAYS` (1095). `resolvePlace` turns a stated birth region into a class against a date, so pre-union Newfoundland is its own case. |
| `rules.ts` | Section 3(1) as a table. One `Rule` per classified paragraph with a `provision`, a one-line `title` (the "why" column in the report), a `sourceId` into `sources.ts`, and a `test` that returns `match`, `no` or `unknown` with the facts it would need. Every rule runs against every person; there is no first-match-wins. |
| `classify.ts` | The fold. `classifyChain(people)` runs oldest-first, each person's parent being the previous entry. Per person: detect anything the tool declines to model and stop; work out former-Act (1946/1952) citizenship; run the death counterfactual that makes 3(1.2)-3(1.5) reachable; run every rule and keep every trace line, matched or not; apply the bars in 3(2.1)-3(2.5); resolve precedence; apply the first-generation limit where it still bites; decide whether an unresolved rule is material (could it outrank the winner?) and only then mark the person `undetermined`; assemble the `Status`. At chain level it adds the cohort flags, the advisories and the headline, and re-runs the chain once per assumption with the default inverted to mark which assumptions were decisive. |
| `precedence.ts` | Which of several matches wins: 3(6.3), then 3(6.4), then a total tie-break order. The one tie the Act leaves open, (o) against (q), is settled from a published GCMS cascade and the trace says so. |
| `bars.ts` | Subsections 3(2.1)-3(2.5): alienage declarations, grants, renunciations, and the two derivative bars that need the parent's paragraph. |
| `fgl.ts` | Subsection 3(3) as C-3 left it: only births abroad on or after `CIF`, only on (b), with the 3(5) Crown-service exception. |
| `deeming.ts` | Subsection 3(7): for each paragraph, the effective date rule (from birth, or a fixed 1947/1949 date) and the provision to cite. |
| `facts.ts` | The fact catalogue: for each of the eighteen facts, the question to ask, why it is asked, the documents that would settle it, and, where safe, a default to assume when it has not been asked. Exactly four facts have no default and make a person `undetermined` until answered. |
| `advisory.ts` | Per-person uncertainty flags (the paragraph rests on a contested reading or a judgment call) and chain-level advisories (how the department handles a file like this one), both reported separately from the classification, never folded into it. |
| `documents.ts`, `orgIds.ts` | The document list the checklist draws on, and IRCC's ORG ID routing table transcribed from the ATIP release. |
| `fixtures.ts` | Synthetic chains shared by the engine tests and by the report, markdown, share-code and interview tests. No real person's dates appear anywhere in the repository; see the personal-data section of `.gitignore`. |

The data flow from storage to screen:

```
localStorage["c3check.draft.v1"]          draftStore.ts
  -> Draft { lines: LineDraft[] }         draft.ts (migrateDraft validates)
  -> chainFrom(line): Person[]            draft.ts
  -> classifyChain(people)                c3/classify.ts
  -> ChainResult
       -> result components               components/result/*
       -> reportText(result)              report.ts      (plain text)
       -> reportMarkdown(result, {line})  markdown.ts    (.md with a state block)
       -> encodeShareCode(result)         shareCode.ts   (the code)

and back:
  .md  -> parseLineDocument -> migrateLine -> LineDraft
  code -> decodeShareCode -> SharedLine -> sharedChainRows -> ChainTable
```

### The interview (`src/lib/draft.ts`, `src/lib/interview.ts`, `src/components/interview/`)

`draft.ts` is the stored model and its reducers. A `Draft` holds `lines`, each
`LineDraft` holding `people` in engine order (oldest first, no reversal
anywhere), a named `applicantId` rather than a position, and the answers given.
A `PersonDraft` records not only the facts set but which questions were put
(`answered`) and which defaults were left standing at the confirm pass
(`acceptedDefaults`), so the tool can tell an assumption from an answer.
`DRAFT_VERSION` is 2; `migrateDraft` reads version 1 and 2, never throws, and
drops anything it does not recognise rather than failing the whole draft.

`draftStore.ts` is a `useSyncExternalStore`-shaped store over the one storage
key, with a cached parse so snapshots stay referentially stable, an in-memory
fallback when storage is unavailable, and a `storage` event subscription for
other tabs. `useDraft.ts` exposes it as hooks. `consent.ts` is the same shape
over the consent key, and `clearStoredData` there resets both.

`interview.ts` has no precomputed question list. After every answer,
`stepPlan(line)` rebuilds the queue from the line as it now stands: identity
for everyone first; then facts, answered ones first and then whatever
`classifyChain` reports as missing; then "add an earlier generation" for as
long as the chain has no anchor; then one offer to add a descendant; then a
confirm pass, one screen per person, listing the assumptions that turned out
to be decisive. Questions the engine never asks for never appear, which is why
most interviews are short.

The URL carries only an ordinal. `?step=N` is a clamped index into that queue,
so a page in the browser history reads `/check/interview?step=4` and which
question that was depends entirely on what is stored on the device.
`InterviewRoot` pushes a history entry per answer and the Back button is
`window.history.back()`; the breadcrumb trail (`crumbTrail`) groups visited
steps by person and a click on one is a jump to that ordinal. Progress shown
in `StatusStrip` is structural and never a verdict.

The step components are one file per screen: `PersonStep` (label, birth date,
region, living or died), `DateFields` (three boxes plus "I only know the year",
with a warning when a date falls near a statutory boundary, from
`precision.ts`), `FactStep` (yes / no / "I do not know yet"), `PresenceStep`
(the one numeric fact), `AddAncestorStep`, `AddDescendantStep`, `ConfirmStep`,
and the shared primitives in `fields.tsx`. `dateEntry.ts` holds all the
validation for the date boxes.

### GEDCOM import (`src/lib/gedcom/`)

`tokenizeGedcom` -> `parseGedcom` -> `ancestralPaths` -> `previewPath` ->
`lineFromPath`.

- `tokenize.ts` splits lines, joins `CONC`/`CONT`, and skips anything
  malformed, counting it into `warnings` instead of throwing.
- `parse.ts` reads only the tags listed in `KEPT` (names, sex, birth,
  christening, death, burial, family links, dates, places) and drops every
  other record before it reaches memory. `parse.test.ts` parses a fixture full
  of notes, sources, addresses and medical facts and asserts that none of that
  text survives. The file is capped at `MAX_BYTES` (20 MB) before it is read
  and `MAX_INDIVIDUALS` (100,000) after.
- `dates.ts` parses GEDCOM dates into exact, approximate or unparsed, keeping
  the qualifier, taking the earliest bound of a range, and refusing
  non-Gregorian calendars.
- `places.ts` guesses a birth region from a place string with a confidence and
  a reason. Every guess is a suggestion for a radio button, never a decision.
- `paths.ts` walks parent links breadth-first from a chosen person, one parent
  per step, stopping at someone whose place looks Canadian, at a dead end, at
  a cycle, or at the depth and path caps. Paths are ranked structurally (anchor
  found, dates present, place confidence); the ranking deliberately says
  nothing about legal merit.
- `toDraft.ts` turns a path into a `LineDraft` with every person still marked
  unconfirmed, so each identity screen is visited before anything is relied on.
  `previewPath` runs the real engine over a path with no facts so the import
  page can say in a sentence what each candidate line would come to.

`ImportRoot` holds the parsed file in React state only, sniffs for a c3check
markdown document first, previews the top five paths for the chosen person,
and appends the chosen one as a new line.

### Output (`src/lib/report.ts`, `src/lib/markdown.ts`, `src/lib/shareCode.ts`)

Three serialisations of a `ChainResult`, all pure and clock-free, with the
generation date passed in by the caller.

`report.ts` is the plain-text report and also the presentation logic the page
shares: `chainRows` (the generation table), `documentChecklist`,
`groupAssumptions`, and the words for verdicts and confidence. It also builds
the same `ChainRow` type from a decoded share code (`sharedChainRows`) and the
tests hold the two in step.

`markdown.ts` is the downloadable `.md`. It is a readable report and, under the
heading `## c3check state`, a fenced JSON block carrying the `LineDraft` it was
made from. `parseLineDocument` finds that block, validates it through the same
`migrateLine` that storage uses, and returns either a line or a sentence saying
why not. The fence is one backtick longer than any run inside the JSON, and the
closing fence is matched by length, so a name containing backticks round-trips.

`shareCode.ts` is the code on a finished result, e.g. `koqqg1870syv1`: one
letter per generation for the paragraph or outcome, the earliest generation's
birth year, the applicant's index when it is not the last generation, two check
characters, and a version. `encodeShareCode` reads `statuses` and
`applicantIndex` and nothing else on the result, and `shareCode.test.ts`
builds a line out of distinctive marker strings and fails if any of them
appears in the code or comes back out of it. The check characters are a pair
of positional sums over GF(31) that catch every single-character error at any
length and every two-character error up to 22 generations; the comments on
`checkCharactersFor` give the proof sketch. Letters are frozen per version,
and each version records which consolidation of the Act it was written under,
so a code opened later still renders with the meanings it was made with.
`MAX_GENERATIONS` (200) bounds the render and is checked before anything is
allocated per generation.

The result components under `src/components/result/` render these: `Headline`
(the answer card, with the share code inline), `ChainTable`, `PersonCard`,
`Advisories`, the sections in `ResultSections.tsx`, and `ReportActions`
(print, download, copy). `components/share/` holds `CodeLookup` (decode before
navigating, so a typo costs no page load) and `SharedResult`, a Server
Component that reads nothing from the browser.

### Sources and site constants

`src/lib/sources.ts` is the registry every rule cites by `id`, and what
`/sources` renders. `ACT_AS_OF` is the consolidation the rules were encoded
against and appears on the home page, the report footer, the markdown front
matter and the shared page. `catalogue.test.ts` fails if a rule cites an id
that is not in the registry, which is the mechanism that keeps "add the source
first" true.

`src/lib/changelog.ts` is a classification changelog, not a commit log: one
entry per change that alters what the tool would tell somebody about their
own family (a paragraph assigned differently, an advisory no longer raised, a
question no longer asked), each saying what to re-run. It renders collapsed
at the foot of `/sources`, so a person holding an older printed result can
find out why a newer one differs without reading a diff.

`src/lib/site.ts` holds the constants that appear in more than one place:
URLs, the two storage keys, `POLICY_UPDATED`, `SITE_UPDATED` and `SITE_URL`.
The comments there explain the asymmetry between the keys: `CONSENT_KEY` is
versioned and bumping it re-prompts everyone, while `DRAFT_KEY` never changes
and the version lives inside the stored JSON instead.

### Tests and invariants

Vitest runs in the `node` environment with `include: ["src/**/*.test.ts"]`,
and that glob is doing enforcement: a `.test.tsx` is never collected, so every
decision that wants a test has to live in a pure module. Components are
checked by `tsc`, `next build` and `eslint-plugin-jsx-a11y` instead.

Three tests at the root of `src/` walk the tree rather than test a module:

- `ascii.test.ts`: every `.ts`, `.tsx` and `.css` file under `src/` uses only
  characters on a US keyboard, and does not smuggle curly punctuation back in
  as HTML entities.
- `isolation.test.ts`: no `<script src>`, no `next/script` import, no `src=`
  pointing at another host anywhere under `src/` or `public/`, and any
  `<iframe>` that is ever added must carry a literal `sandbox` without
  `allow-same-origin`.
- `promises.test.ts`: the only `localStorage` keys ever written are the two
  named on `/privacy`, and that page still contains the sentences the code is
  keeping true.

The module tests follow the code: `c3/classify.test.ts` reproduces the
published GCMS cascade end to end and covers each subsection; `bars`, `fgl`,
`dates` and `catalogue` test their tables; `gedcom/*.test.ts` cover the
tokenizer, the discard rule, dates, places, path search and conversion;
`draft`, `interview`, `report`, `markdown`, `shareCode`, `sources`,
`dateEntry` and `precision` each have a file. `interview.test.ts` runs four
scripted answerers (adversarial, evasive, persistent, prolific) over every
fixture and asserts the interview terminates, never repeats a question, and
leaves nothing unresolved when it says it is done. `shareCode.test.ts` sweeps
every single substitution, insertion, deletion and adjacent swap of a code and
asserts each is caught.

### Conventions you will meet in the code

- **Long header comments.** Most modules open with a comment that says what
  the module is for, what it deliberately does not do, and which other file
  depends on that. They are the design record; read them before changing a
  module's contract.
- **Pure where possible, clock reads at the edges.** The engine, the interview
  model, the importers and the three output formats take every input as an
  argument. The clock is read in `draftStore.writeDraft`, in `ResultRoot` (to
  pass `generatedOn`), in `ImportRoot` (to pass the current year), in
  `consent.acceptTerms` and in the health route, and nowhere else.
- **Every failure is a sentence.** Parsers return `{ ok: false, reason }`
  rather than throwing, and the reason is written for the person who will read
  it. Throws are confined to engine preconditions that callers guard.
- **`undetermined` is never rendered as a failure**, and the interview never
  shows a verdict before the result page.
- **Promises in prose are kept by tests.** When `/privacy` says something is
  "enforced by a test rather than promised", the test is one of the three root
  invariants, `gedcom/parse.test.ts` or `shareCode.test.ts`.
- **ASCII only under `src/`.** Non-ASCII characters are written as escapes;
  the reports use `->` and no tabs.
- **Synthetic fixtures only.** `.gitignore` refuses `*.ged` and `*.local.ts`
  so a real chain used for debugging cannot be committed by accident.
- **Styling** is Tailwind 4 over CSS-variable tokens, `buttonClasses()` is a
  string helper rather than a component, and controls that should not print
  carry `print:hidden`.

## Licence

| What | Licence | File |
|---|---|---|
| Source code | Apache-2.0 | `LICENSE` |
| Prose: README, the `/sources`, `/terms` and `/privacy` copy, the interview questions, the rule-trace explanations | CC BY 4.0 | `LICENSE-docs` |
| Quoted legislation and ATIP passages | not ours to license | `COPYRIGHT` |
| **Your own results** | **yours: no attribution, no conditions** | n/a |

Apache-2.0 rather than MIT for three reasons specific to this project: section
4(b) requires a modified file to say it was modified, which suits a tool whose
whole premise is that contested readings stay visible; section 6 withholds the
name, which is the only real protection against a stripped-down fork calling
itself c3check; and sections 7-8 disclaim warranty and limit liability far more
carefully than MIT's single sentence, which matters for software that produces
legal-adjacent output. `/terms` covers people using the hosted site; the licence
covers people taking the code, and those are different populations.

No open source licence can stop someone selling this with the caveats removed;
none restricts commercial use or requires accuracy. What guards against that is
the name, the `NOTICE` file, and `/terms`.

If you fork this and change how a paragraph is read, please say so prominently.
A confident answer on a genuinely unsettled point is the specific failure this
project exists to avoid.
