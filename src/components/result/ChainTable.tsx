"use client";

/**
 * The whole line, in one table.
 *
 * The report is long on purpose, and it used to go straight from the headline
 * into prose cards, which leaves an officer or a lawyer nothing to scan. This is
 * the compact view: one row per generation, the paragraph, the date, and the
 * reason, with no generations compiled together and nothing truncated.
 *
 * A real `<table>`, unlike `PersonCard`, and the two are not in competition: a
 * card carries twelve fields and takes `break-inside: avoid` so a printed
 * generation is never split across a page; four columns of the same data is a
 * different job. The `overflow-x-auto` wrapper is what keeps it honest on a
 * phone: the table scrolls inside its own box rather than making the whole page
 * scroll sideways.
 *
 * Every cell comes from a `ChainRow`, built by `chainRows` for a result worked
 * out in this browser and by `sharedChainRows` for one that arrived as a share
 * code; the markdown export renders the same rows again. **This component knows
 * which four columns exist and nothing whatever about where the values came
 * from**, which is what lets a stranger's link and the real report be one table
 * rather than two that agree until the next change to either.
 *
 * The heading, the intro and the badge are all passed in for the same reason.
 * "Every generation you entered" and a badge reading "you" are both true of
 * your own report and both false on somebody else's, and a default here would
 * put the wrong one on the page by omission.
 *
 * Not shown: the engine's ORG ID, which `PersonCard` surfaces with the criteria
 * IRCC records against it. It needs that context to mean anything.
 */

import type { ChainRow } from "@/lib/report";

export function ChainTable({
  rows,
  heading,
  intro,
  applicantLabel,
}: {
  rows: ChainRow[];
  heading: string;
  intro: React.ReactNode;
  /**
   * The badge on the applicant's row. "you" on your own report, "applicant" on
   * a shared one. One word where possible: the pill sits in the narrowest
   * column and is never allowed to break.
   */
  applicantLabel: string;
}) {
  return (
    <section aria-labelledby="chain" className="mt-12">
      <h2 id="chain" className="text-lg font-semibold tracking-tight">
        {heading}
      </h2>
      <p className="mt-2 leading-7 text-muted">{intro}</p>

      <div className="mt-6 overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[44rem] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border bg-surface">
              <Th>Person</Th>
              <Th>Paragraph</Th>
              <Th>Citizen as of</Th>
              <Th>Why</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.personId}
                className="break-inside-avoid border-b border-border last:border-b-0 align-top"
              >
                <Td>
                  <span className="font-medium">{row.person}</span>
                  {/*
                    Its own line, sized to its text, and never broken. Inline
                    after the name it had the narrowest column in the table to
                    fit in, so a two-word label wrapped *inside the pill* and
                    rendered as two half-pills stacked on top of each other.
                  */}
                  {row.isApplicant ? (
                    <span className="mt-1 block w-fit whitespace-nowrap rounded-full bg-brand/10 px-2 py-0.5 text-xs font-medium text-brand">
                      {applicantLabel}
                    </span>
                  ) : null}
                </Td>
                <Td>
                  <span
                    className={
                      row.paragraphIsProvision
                        ? "font-mono whitespace-nowrap"
                        : "text-muted"
                    }
                  >
                    {row.paragraph}
                  </span>
                </Td>
                <Td>{row.citizenAsOf}</Td>
                <Td>
                  <span className="text-muted">{row.why}</span>
                  {row.note === null ? null : (
                    <span className="mt-1 block text-xs text-subtle">
                      {row.note}
                    </span>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th
      scope="col"
      className="px-4 py-3 text-xs font-semibold uppercase tracking-widest text-subtle"
    >
      {children}
    </th>
  );
}

function Td({ children }: { children: React.ReactNode }) {
  return <td className="px-4 py-3 leading-6">{children}</td>;
}
