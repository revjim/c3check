import type { Metadata } from "next";
import Link from "next/link";
import { buttonClasses } from "@/components/button";
import { CodeLookup } from "@/components/share/CodeLookup";

/**
 * The page for an address that is nothing at all.
 *
 * It exists because `src/app/[code]/page.tsx` sits at the root and so catches
 * every unmatched single-segment path: `/favicon.ico`, `/wp-admin`, a mistyped
 * `/sourses`. Those call `notFound()` and would otherwise land on Next's own
 * default page, which has none of this site's chrome and says nothing useful.
 *
 * The lookup box is here rather than only on the code page because the most
 * likely way to arrive is a link that lost its last few characters in a chat
 * client, and the reader has the original somewhere.
 */
export const metadata: Metadata = {
  title: "Not found",
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return (
    <div className="mx-auto w-full max-w-2xl px-6 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">
        There is nothing at this address
      </h1>
      <p className="mt-4 leading-7 text-muted">
        The page may have moved, or the link may have lost a character on its
        way here.
      </p>

      <div className="mt-10 rounded-lg border border-border bg-surface p-6">
        <CodeLookup />
      </div>

      <div className="mt-10 flex flex-wrap items-center gap-4">
        <Link href="/check" className={buttonClasses("primary")}>
          Check a family line
        </Link>
        <Link
          href="/"
          className="text-sm text-brand underline underline-offset-4"
        >
          Back to the start
        </Link>
      </div>
    </div>
  );
}
