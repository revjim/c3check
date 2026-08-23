import type { Metadata } from "next";
import { Collapsible } from "@/components/result/Collapsible";
import { CHANGELOG } from "@/lib/changelog";
import { formatDate } from "@/lib/format";
import { ACT_AS_OF, SOURCES, SOURCES_BY_KIND } from "@/lib/sources";

export const metadata: Metadata = {
  title: "Sources",
  description:
    "The legislation, case law, and IRCC guidance that c3check's classification rules are built from.",
};

export default function SourcesPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Sources</h1>
      <p className="mt-4 text-muted">
        Every rule this tool applies traces back to one of the documents below.
        Classification rules are encoded against the <em>Citizenship Act</em> as
        amended {ACT_AS_OF}.
      </p>

      {SOURCES_BY_KIND.map(({ kind, label }) => {
        const items = SOURCES.filter((s) => s.kind === kind);
        if (items.length === 0) return null;

        return (
          <section key={kind} className="mt-12">
            <h2 className="text-xs font-semibold uppercase tracking-widest text-subtle">
              {label}
            </h2>
            <ul className="mt-4 space-y-8">
              {items.map((s) => (
                <li key={s.id}>
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-brand underline decoration-brand/40 underline-offset-4 hover:decoration-current"
                  >
                    {s.title}
                  </a>
                  <p className="mt-1 text-sm text-subtle">
                    {/* One expression, so JSX does not insert whitespace
                        between the citation and the comma. */}
                    {s.inForce ? `${s.citation}, ${s.inForce}` : s.citation}
                  </p>
                  {s.note ? (
                    <p className="mt-2 text-sm leading-6 text-muted">{s.note}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <div className="mt-16 rounded-lg border border-border bg-surface p-5">
        <Collapsible
          id="changelog"
          summary={
            <h2 className="text-sm font-medium">
              What has changed
              <span className="ml-2 font-normal text-subtle">
                {CHANGELOG.length} updates since{" "}
                {formatDate(CHANGELOG[CHANGELOG.length - 1].date)}
              </span>
            </h2>
          }
        >
          <p className="mt-3 text-sm leading-6 text-subtle">
            Changes that could alter what this tool tells you about your own
            family. A result printed last month and one printed today can
            differ; this is where to find out why.
          </p>
          <ol className="mt-6 space-y-8">
            {CHANGELOG.map((entry) => (
              <li key={`${entry.date}-${entry.summary}`}>
                <p className="text-xs font-semibold uppercase tracking-widest text-subtle">
                  {formatDate(entry.date)}
                </p>
                <h3 className="mt-1 font-medium">{entry.summary}</h3>
                <p className="mt-2 text-sm leading-6 text-muted">
                  {entry.detail}
                </p>
                {entry.credit === undefined ? null : (
                  <p className="mt-2 text-sm leading-6 text-subtle">
                    {entry.credit}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </Collapsible>
      </div>
    </div>
  );
}
