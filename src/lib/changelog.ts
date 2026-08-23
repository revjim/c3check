/**
 * What has changed, in the words of somebody who has to trust the answer.
 *
 * This is a *classification* changelog, not a commit log. An entry earns its
 * place by changing what the tool would tell somebody about their own family:
 * a paragraph it now assigns differently, an advisory it no longer raises, a
 * question it stops asking. Anything that only moves pixels stays out, with one
 * standing exception for a change somebody would otherwise report as a bug.
 *
 * The reason it exists at all: a result printed in August and a result printed
 * in September can differ, and the person holding the older one deserves to be
 * able to find out why without reading a diff. Every entry that changes an
 * outcome says what to re-run.
 *
 * Newest first. Dates are the day the change went live.
 */

export type ChangelogEntry = {
  /** ISO date, the day it was deployed. */
  date: string;
  /** One line, in the past tense, naming what changed for the reader. */
  summary: string;
  /** The detail, for somebody deciding whether to re-run their line. */
  detail: string;
  /** Who raised it, where they are creditable and consented by posting publicly. */
  credit?: string;
};

export const CHANGELOG: ChangelogEntry[] = [
  {
    date: "2026-08-23",
    summary: "Stopped telling people their application is on hold",
    detail:
      "The tool reported two cohorts as set aside by IRCC: claims running through an ancestor who died before the amendment that corrected their status, and a (q) whose parent is also a (q). Both readings came from documents in ATIP release 1A-2025-14201 that are provably earlier than the guidance at pages 132 to 136 of the same release, and that guidance resolves both questions. It directs officers to assess whether an ancestor \"would have become a Canadian citizen under the 2009, 2015 or 2025 amendments to the Act, were it not for their death\", and it says a parent deemed a citizen as of 1 January 1947 under subsection 3(7) satisfies paragraph 3(1)(q)'s parent test, which is what a (q) parent is. The processing-pause advisory, the two excluded-cohort advisories and the uncertainty flags that went with them are gone, replaced by advisories that say what the guidance says. Nobody's paragraph changed; what changed is what the tool says IRCC will do with it. Re-run your line.",
    credit: "Raised by CounterI, DrNo666, BlankWall0 and residualRichey; the page-by-page dating argument is badfordabidness's.",
  },
  {
    date: "2026-08-22",
    summary: "Fixed a claim stopping dead at an ancestor who died before 1947",
    detail:
      "A line running through someone born in Canada who died before 1 January 1947 failed at that generation and took every generation after it down. Subsections 3(1.2), 3(1.3) and 3(1.4) exist to carry a claim past exactly that death, and the engine could not reach them: it asked whether the parent became a citizen before asking whether they would have. The deceased ancestor still shows no paragraph of their own, which is IRCC's own position, but their descendants now classify. Re-run your line if it stopped at a pre-1947 death.",
    credit: "Reported by MidAtlanticAtoll and AirportCarpetFanFics; diagnosed by Emotional-Test3329.",
  },
  {
    date: "2026-08-22",
    summary: "Made the form fields visible, and labelled the tool beta",
    detail:
      "Input, button and radio-card borders were drawn at about 1.3:1 against the page, well under the 3:1 that WCAG asks for the edge of a control, so the fields were hard to find. There are two border weights now and every control uses the darker one. The results page also carries a beta notice: this tool is experimental, and a result should be checked against the sources rather than relied on.",
    credit: "Raised by CounterI and Robert_Walter.",
  },
  {
    date: "2026-08-22",
    summary: "Added shareable result codes",
    detail:
      "A finished result now has a short code and a link that carries one letter per generation and the earliest birth year, and nothing else. No names, no places, no other dates.",
  },
  {
    date: "2026-08-16",
    summary: "First public release",
    detail:
      "Classification against the Citizenship Act as amended 15 December 2025, an interview that asks only what could change the answer, GEDCOM import, and a report that shows its working.",
  },
];
