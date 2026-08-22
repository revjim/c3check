/**
 * Somebody else's result, from twelve characters in a link.
 *
 * **Reads nothing from this browser.** No `useDraft`, no `currentLine`, no
 * storage of any kind, and that is not an implementation detail: those read the
 * *viewer's* data, and one of them on this page would render the reader's own
 * family under a heading about a stranger's. A Server Component, so there is
 * nothing here that could.
 *
 * A visitor arriving cold never passes `ConsentGate`, which is mounted only
 * under /check. So what it says is said here inline and non-blocking, on the
 * same reasoning that keeps /terms and /privacy readable without accepting
 * anything: a clickwrap between a stranger and a link they were sent would
 * simply lose them, and they are entering nothing to consent about.
 *
 * **One caveat block, not three.** This page carried a box above the table, a
 * four-item list of what a code omits, and a three-point footer, which was
 * more hedging than table and buried the one thing a stranger genuinely cannot
 * infer: that a result resting on an unconfirmed assumption looks exactly like
 * one that does not. That sentence survives; the rest is said once.
 */

import Link from "next/link";
import { buttonClasses } from "@/components/button";
import { ChainTable } from "@/components/result/ChainTable";
import { CodeLookup } from "@/components/share/CodeLookup";
import { sharedChainRows, sharedSummary, sharedTitle } from "@/lib/report";
import type { SharedLine } from "@/lib/shareCode";
import { rulesAsAtFor } from "@/lib/shareCode";
import { SITE_URL } from "@/lib/site";
import { ACT_AS_OF } from "@/lib/sources";

export function SharedResult({ line, code }: { line: SharedLine; code: string }) {
  const rulesAsAt = rulesAsAtFor(line.version);

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-16">
      <p className="text-sm font-semibold uppercase tracking-widest text-subtle">
        Shared result
      </p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">
        {sharedTitle(line)}
      </h1>
      <p className="mt-4 leading-7 text-muted">{sharedSummary(line)}</p>

      <div className="mt-8 rounded-lg border border-brand/30 bg-brand/5 p-5">
        <p className="leading-7">
          <strong className="font-semibold">
            This is a summary of somebody else&apos;s family line, anonymised.
          </strong>{" "}
          The code behind it carries one paragraph of section 3 of the{" "}
          <em>Citizenship Act</em> per generation and the year the earliest of
          them was born. No names, no places, no other dates, and none of the
          facts any of the answers rested on, so a result resting on an
          unconfirmed assumption looks exactly like one that does not. Only the
          person who made it has the full report.
        </p>
      </div>

      <ChainTable
        rows={sharedChainRows(line)}
        heading="The line, generation by generation"
        intro={
          <>
            G0 is the earliest generation in the line, born in {line.g0Year}.
            Each row below it is that person&apos;s child. The badge marks the
            generation the result is about.
          </>
        }
        applicantLabel="the applicant"
      />

      <section aria-labelledby="vintage" className="mt-12">
        <h2 id="vintage" className="text-lg font-semibold tracking-tight">
          Which rules produced it
        </h2>
        {rulesAsAt === null ? (
          <p className="mt-2 leading-7 text-muted">
            This code does not name a set of rules this build has a record of.
          </p>
        ) : (
          <p className="mt-2 leading-7 text-muted">
            Classified under c3check&apos;s reading of the{" "}
            <em>Citizenship Act</em> as amended {rulesAsAt}. The letters in a
            code are frozen when it is made, so this page keeps saying what it
            said even if the rules move; the wording of each paragraph above is
            how that paragraph reads today.
          </p>
        )}
        {rulesAsAt !== null && rulesAsAt !== ACT_AS_OF ? (
          <p className="mt-3 leading-7 text-muted">
            <strong className="font-medium text-foreground">
              c3check has been revised since this code was made.
            </strong>{" "}
            It now reads the Act as amended {ACT_AS_OF}. The same line entered
            today could come out differently, so it is worth running again.
          </p>
        ) : null}
      </section>

      <section
        aria-labelledby="your-own"
        className="mt-12 rounded-lg border border-border bg-surface p-6"
      >
        <h2 id="your-own" className="text-lg font-semibold tracking-tight">
          Check your own line
        </h2>
        <p className="mt-2 leading-7 text-muted">
          Free, no account, and it runs entirely in your browser: your names,
          dates and places are never sent anywhere. At the end you can make a
          code like this one, if you want to.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Link href="/check" className={buttonClasses("primary")}>
            Check a family line
          </Link>
          <Link
            href="/sources"
            className="text-sm text-brand underline underline-offset-4"
          >
            Read the sources first
          </Link>
        </div>

        <div className="mt-8 border-t border-border pt-6">
          <p className="text-sm leading-6 text-subtle">
            This page&apos;s code, to paste into a spreadsheet or a thread:
          </p>
          <p className="mt-2 font-mono text-sm break-all">{code}</p>
          <p className="mt-1 font-mono text-sm break-all text-subtle">
            {SITE_URL}/{code}
          </p>
        </div>

        <div className="mt-8 border-t border-border pt-6">
          <CodeLookup />
        </div>
      </section>

      <footer className="mt-16 border-t border-border pt-6 text-sm leading-6 text-muted">
        <p>
          <strong className="font-medium text-foreground">
            This is not legal or immigration advice.
          </strong>{" "}
          c3check is an educational tool that reads a statute, and it can be
          wrong. Only IRCC can decide whether someone is a citizen.
        </p>
        <p className="mt-3">
          Verify any of this against the{" "}
          <Link
            href="/sources"
            className="text-brand underline underline-offset-4"
          >
            primary sources
          </Link>
          . Nothing on this page was read from or written to your device; see
          the{" "}
          <Link
            href="/privacy"
            className="text-brand underline underline-offset-4"
          >
            privacy policy
          </Link>
          .
        </p>
      </footer>
    </div>
  );
}

/**
 * A code that is shaped like one and is not readable.
 *
 * Not a 404, and that is the whole value of having check characters: the
 * difference between "this address is nothing" and "one character of this got
 * changed on its way to you" is the difference between giving up and asking for
 * the link again.
 */
export function SharedResultNotReadable({
  reason,
  code,
}: {
  reason: string;
  code: string;
}) {
  return (
    <div className="mx-auto w-full max-w-2xl px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">
        That code could not be read
      </h1>
      <p className="mt-4 leading-7 text-muted">{reason}</p>
      <p className="mt-4 leading-7 text-muted">
        If it came from a link, the safest fix is to open the link again rather
        than retype the code from a screenshot.
      </p>

      <div className="mt-10 rounded-lg border border-border bg-surface p-6">
        <CodeLookup initial={code} />
      </div>

      <p className="mt-10 leading-7 text-muted">
        c3check works out which paragraph of the <em>Citizenship Act</em>{" "}
        applies to each generation of a family line. It is free, needs no
        account, and runs entirely in your browser.
      </p>
      <Link href="/check" className={buttonClasses("primary", "mt-6")}>
        Check a family line
      </Link>
    </div>
  );
}
