/**
 * What IRCC is doing with files like this one, which is not the same question
 * as what the Act says.
 *
 * Placed **before** the generation-by-generation table, because how the
 * department handles a chain changes what somebody should do today and the
 * table does not.
 *
 * A server component now: there is nothing to answer here. There was, while the
 * December 2025 processing pause turned on whether a certificate had ever been
 * issued to a remedied ancestor; the guidance at ATIP pp. 132 to 136 settled
 * the questions that pause was waiting on, and the control went with it.
 */

import type { ChainResult } from "@/lib/c3";
import { humaniseDates } from "@/lib/format";
import { SourceLink } from "./SourceLink";

export function Advisories({ result }: { result: ChainResult }) {
  if (result.advisories.length === 0) return null;

  return (
    <section aria-labelledby="advisories" className="mt-12">
      <h2 id="advisories" className="text-lg font-semibold tracking-tight">
        What IRCC is doing with files like this
      </h2>
      <p className="mt-2 leading-7 text-muted">
        Separate from the classification above, and not folded into it. This is
        the department&apos;s own guidance on how a chain like yours is read,
        which is worth having in your hands whether or not it agrees with the
        Act.
      </p>

      <div className="mt-6 space-y-6">
        {result.advisories.map((advisory) => (
          <article
            key={advisory.id}
            className="break-inside-avoid rounded-lg border border-brand/30 bg-brand/5 p-5"
          >
            <h3 className="font-medium">{advisory.title}</h3>
            <p className="mt-2 leading-7 text-muted">{humaniseDates(advisory.detail)}</p>

            {advisory.action === undefined ? null : (
              <div className="mt-4 rounded-lg border border-border bg-background p-4">
                <h4 className="text-sm font-semibold uppercase tracking-widest text-subtle">
                  What you can do
                </h4>
                <p className="mt-2 leading-7">{humaniseDates(advisory.action)}</p>
              </div>
            )}

            {advisory.documents === undefined ? null : (
              <div className="mt-4 rounded-lg border border-border bg-background p-4">
                <h4 className="text-sm font-semibold uppercase tracking-widest text-subtle">
                  What to go and find
                </h4>
                <ul className="mt-2 ml-5 list-disc space-y-1 leading-7">
                  {advisory.documents.map((document) => (
                    <li key={document}>{humaniseDates(document)}</li>
                  ))}
                </ul>
              </div>
            )}

            {advisory.orgId === undefined ? null : (
              <p className="mt-4 text-sm leading-6 text-muted">
                Files like this are given ORG ID{" "}
                <span className="font-mono text-foreground">
                  {advisory.orgId}
                </span>
                . The first character is a capital letter O, not a zero; the
                text layer of the released PDF renders it as a zero and the page
                image does not.
              </p>
            )}

            <p className="mt-4 text-sm text-muted">
              <SourceLink sourceId={advisory.sourceId} />
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}
