"use client";

/**
 * The code and the link, inside the answer card.
 *
 * **No button and no card of its own.** Both used to exist: a section under the
 * chain table, headed "Share this result as a link", with two lists of what a
 * code does and does not carry and a "Make a share code" button under them. It
 * argued its case at length and then asked permission to do the thing, which
 * put a paragraph of privacy reasoning between the reader and a link they had
 * already decided they wanted. A finished result simply has an address now, and
 * the two-line version of the reasoning sits beside it.
 *
 * **Computed on render, and still stored nowhere.** That is the part that has
 * to stay true rather than the button: /privacy says this browser holds two
 * keys and no third, and `src/promises.test.ts` fails the build if a code is
 * ever cached into the draft. Showing one costs a checksum over a dozen
 * characters, so there was never anything to cache.
 *
 * Renders nothing on an unfinished line, and the two conditions are not the
 * same one. `encodeShareCode` refuses a *person* with no settled answer, which
 * is the narrower case; `incomplete` is a verdict about the *chain* and leaves
 * every person in it perfectly encodable, so a line that has simply not reached
 * an anchor yet would otherwise be handed a permanent address directly beneath
 * a card headed "no ancestor to reason from yet" and a button asking for one.
 */

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { buttonClasses } from "@/components/button";
import type { ChainResult } from "@/lib/c3";
import { copyText } from "@/lib/clipboard";
import { encodeShareCode } from "@/lib/shareCode";
import { SITE_URL } from "@/lib/site";

export function ShareCode({ result }: { result: ChainResult }) {
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  const encoded =
    result.headline.verdict === "incomplete" ? null : encodeShareCode(result);
  if (encoded === null || !encoded.ok) return null;
  const url = `${SITE_URL}/${encoded.code}`;

  async function copy() {
    const ok = await copyText(url);
    setCopied(ok ? "done" : "failed");
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied("idle"), 4000);
  }

  return (
    <div className="mt-6 border-t border-border pt-5">
      <p className="text-sm text-subtle">Share this result</p>
      {/*
        Shows the absolute URL, which is what a reader would paste, but routes
        relatively so a click stays inside the app it is served from. The two
        are the same address in production, and only a local or preview build
        can tell them apart.

        The bare code is not shown beside it. It used to be, on the grounds that
        somebody pasting into a spreadsheet wants the short form, but the code
        is the tail of the URL and reading it off is not work.
      */}
      <Link
        href={`/${encoded.code}`}
        className="mt-1 block font-mono text-sm break-all text-brand underline underline-offset-4"
      >
        {url}
      </Link>

      <div className="mt-3 flex flex-wrap items-center gap-3 print:hidden">
        <button type="button" onClick={copy} className={buttonClasses("secondary")}>
          Copy link
        </button>
        <span aria-live="polite" className="text-sm text-muted">
          {copied === "done"
            ? "Copied."
            : copied === "failed"
              ? "Could not reach the clipboard. Select the link above instead."
              : null}
        </span>
      </div>

      <p className="mt-3 text-sm leading-6 text-muted">
        An anonymised link you can share online. It carries the paragraph that
        applied to each generation and the earliest birth year, and no names, no
        places and nothing else.{" "}
        <Link href="/privacy" className="text-brand underline underline-offset-4">
          Privacy
        </Link>
        .
      </p>
    </div>
  );
}
