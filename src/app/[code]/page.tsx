import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  SharedResult,
  SharedResultNotReadable,
} from "@/components/share/SharedResult";
import { sharedSummary, sharedTitle } from "@/lib/report";
import {
  decodeShareCode,
  looksLikeShareCode,
  normaliseShareCode,
} from "@/lib/shareCode";

/**
 * A shared result, addressed by its code.
 *
 * A single dynamic segment, **not** `[[...code]]`: an optional catch-all at the
 * root is a hard build error while `src/app/page.tsx` exists.
 *
 * At the site root, so the link is short enough to read out. The cost is stated
 * rather than hidden: the code is the address, so it reaches this site's host
 * and its request logs, and /privacy says so in the section that used to
 * promise nothing ever would. It is also why so little is in one.
 *
 * The other cost is that this segment now swallows every unmatched
 * single-segment path. `looksLikeShareCode` is what separates the two failures:
 * `/wp-admin` is nothing and gets the 404 at `src/app/not-found.tsx`, and a
 * code with one character changed gets a page that says so.
 */

export async function generateMetadata(
  props: PageProps<"/[code]">,
): Promise<Metadata> {
  const { code } = await props.params;
  const decoded = decodeShareCode(normaliseShareCode(code));

  // Never indexed, always unfurlable. A search engine has no business holding
  // an index of these; a link preview in the thread somebody posted it to is
  // the entire point, and previews read Open Graph tags rather than robots.
  // The noindex on `src/app/check/layout.tsx` does not reach a root-level route.
  const robots = { index: false, follow: true };

  if (!decoded.ok) {
    return { title: "That code could not be read", robots };
  }

  const title = sharedTitle(decoded.line);
  const description = `${sharedSummary(decoded.line)} A shared c3check result: it carries no names, no places and no dates but the earliest generation's birth year.`;
  return {
    title,
    description,
    robots,
    alternates: { canonical: `/${normaliseShareCode(code)}` },
    openGraph: {
      type: "website",
      title,
      description,
      url: `/${normaliseShareCode(code)}`,
    },
    twitter: { card: "summary", title, description },
  };
}

export default async function SharedCodePage(props: PageProps<"/[code]">) {
  const { code } = await props.params;
  const normalised = normaliseShareCode(code);

  if (!looksLikeShareCode(normalised)) notFound();

  const decoded = decodeShareCode(normalised);
  if (!decoded.ok) {
    return (
      <SharedResultNotReadable reason={decoded.reason} code={normalised} />
    );
  }
  return <SharedResult line={decoded.line} code={normalised} />;
}
