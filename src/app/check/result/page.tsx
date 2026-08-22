import type { Metadata } from "next";
import { Breadcrumb } from "@/components/interview/Breadcrumb";
import { ResultRoot } from "@/components/result/ResultRoot";

export const metadata: Metadata = {
  title: "Your result",
  description:
    "Every generation in the line, the paragraph of the Citizenship Act that applies to each, what the answer rests on, and what is still unknown.",
};

/**
 * A Server Component so `metadata` works, wrapping the one client root.
 *
 * No Suspense boundary here: nothing below reads `useSearchParams`. That is not
 * an oversight. This page reads a family line out of storage, and a query
 * string carrying one would put names and dates in a URL, which is the thing
 * /privacy still rules out.
 *
 * A share code is the opposite case, and the difference is why it is allowed an
 * address of its own at `src/app/[code]/page.tsx`: it carries the paragraph
 * each generation was classified under and not one of the facts behind it, so
 * there is nothing in it for a URL to leak.
 */
export default function ResultPage() {
  return (
    <>
      <Breadcrumb
        trail={[
          { href: "/check", label: "Check" },
          { href: "/check/interview", label: "Interview" },
          { label: "Result" },
        ]}
      />
      <ResultRoot />
    </>
  );
}
