import Link from "next/link";
import { buttonClasses } from "@/components/button";
import { CodeLookup } from "@/components/share/CodeLookup";
import { ACT_AS_OF } from "@/lib/sources";

const STEPS = [
  {
    title: "Start with yourself",
    body: "Your birth date and where you were born. Or upload a GEDCOM file (optional) to speed things along. Nothing else to begin with.",
  },
  {
    title: "Work back one generation at a time",
    body: "Your parent, then theirs. The app will ask the right questions to help you discover the C3 status that applies to each generation. We stop as soon as we reach an ancestor born in Canada.",
  },
  {
    title: "Answer only what matters",
    body: "Most questions never get asked. You only see the ones that can change your answer, and each explains why it is being asked.",
  },
  {
    title: "Get a table based on your family line",
    body: "Every relative, the paragraph that applies to them, when their citizenship took effect, and why, plus the documents to chase if something is still unknown.",
  },
];

export default function Home() {
  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-16">
      <h1 className="text-4xl font-semibold tracking-tight text-balance">
        Which paragraph applies to each generation of your family?
      </h1>

      <p className="mt-5 text-lg leading-8 text-muted">
        Canadian citizenship by descent is not simply a question of whether you
        descend from a Canadian. IRCC classifies{" "}
        <strong className="font-medium text-foreground">every generation</strong>{" "}
        under a specific paragraph of section 3 of the{" "}
        <em>Citizenship Act</em>, and each generation&apos;s answer depends on
        the one before it. c3check follows that chain and shows its reasoning at
        every step.
      </p>

      {/*
        Two ways in, given equal room, because they are equally the point.
        Somebody who was handed a code is not here to check anything: they have
        a link and want to read it, and a box for that under "How it works"
        made the site look as though it had one door.

        It belongs on this page rather than only under /check for a second
        reason: everything under /check sits behind the consent gate, and
        somebody opening a code is entering nothing to consent about.
      */}
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-border p-5">
          <h2 className="font-medium">Check your own line</h2>
          <p className="mt-1 text-sm leading-6 text-subtle">
            Start with yourself and work back a generation at a time. Free, no
            account, and your names and dates never leave this browser.
          </p>
          <Link href="/check" className={buttonClasses("primary", "mt-3")}>
            Check a family line
          </Link>
        </div>

        <div className="rounded-lg border border-border p-5">
          <CodeLookup />
        </div>
      </div>

      <p className="mt-4 text-sm">
        <Link
          href="/sources"
          className="text-muted underline-offset-4 hover:text-foreground hover:underline"
        >
          See the sources first
        </Link>
      </p>

      <h2 className="mt-16 text-sm font-semibold uppercase tracking-widest text-subtle">
        How it works
      </h2>
      <ol className="mt-6 space-y-6">
        {STEPS.map((step, i) => (
          <li key={step.title} className="flex gap-4">
            <span
              aria-hidden
              className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-surface text-sm font-medium text-muted ring-1 ring-border"
            >
              {i + 1}
            </span>
            <div>
              <h3 className="font-medium">{step.title}</h3>
              <p className="mt-1 leading-7 text-muted">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-16 rounded-lg border border-border bg-surface p-5">
        <h2 className="font-medium">Where this is uncertain, it says so</h2>
        <p className="mt-2 text-sm leading-6 text-muted">
          Parts of the guidance behind these rules are withheld from public
          release, and IRCC has paused processing on some categories of claim.
          Where an answer turns on a point nobody can currently resolve,
          c3check flags the row rather than guessing. Rules are encoded against
          the <em>Citizenship Act</em> as amended {ACT_AS_OF}.
        </p>
      </div>

      <p className="mt-16 text-sm text-subtle">
        No ads, no account, nothing for sale.
      </p>
    </div>
  );
}
