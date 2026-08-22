"use client";

/**
 * Turning a finished result into a code, and the code into a link.
 *
 * **Its own block, deliberately not a fourth button in `ReportActions`.** Those
 * three are all "take a copy away with you", and the explainer under them is
 * about which file comes back; it ends by saying a download is as private as
 * wherever you keep it, which is true of a file on a disk and quietly wrong
 * about a URL that reaches a request log. A publish button filed under
 * "keeping a copy" would inherit the wrong frame. It sits directly under the
 * chain table instead, so the reader is looking at the referent while they read
 * what a stranger would see.
 *
 * **Nothing is generated on render, and nothing is stored.** The button is what
 * makes a code, so the reader passes the two lists below on the way to one, and
 * the code is recomputed from the result each time rather than cached in the
 * draft. That second part is a constraint rather than an oversight: /privacy
 * says there are two keys in this browser's storage and no third, and
 * `src/promises.test.ts` fails the build if that stops being true.
 */

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { buttonClasses } from "@/components/button";
import type { ChainResult } from "@/lib/c3";
import { copyText } from "@/lib/clipboard";
import { encodeShareCode } from "@/lib/shareCode";
import { SITE_URL } from "@/lib/site";

export function ShareCode({ result }: { result: ChainResult }) {
  const [code, setCode] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  function make() {
    const encoded = encodeShareCode(result);
    if (!encoded.ok) {
      setCode(null);
      setRefused(encoded.reason);
      return;
    }
    setRefused(null);
    setCode(encoded.code);
  }

  async function copy() {
    if (code === null) return;
    const ok = await copyText(`${SITE_URL}/${code}`);
    setCopied(ok ? "done" : "failed");
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied("idle"), 4000);
  }

  return (
    <section
      aria-labelledby="share-code"
      className="mt-8 rounded-lg border border-border bg-surface p-6 print:hidden"
    >
      <h2 id="share-code" className="text-lg font-semibold tracking-tight">
        Share this result as a link
      </h2>
      <p className="mt-2 leading-7 text-muted">
        c3check can turn this result into a short code, and the code into a
        link. Someone who opens it sees the same four columns as the table
        above: the paragraph for each generation, when citizenship took effect,
        and why.
      </p>

      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        <div>
          <h3 className="text-sm font-medium">What the link would carry</h3>
          <ul className="mt-2 ml-5 list-disc space-y-1 text-sm leading-6 text-subtle">
            <li>the paragraph or outcome for each generation, oldest first</li>
            <li>which generation the result is about</li>
            <li>the year the earliest generation was born</li>
          </ul>
        </div>
        <div>
          <h3 className="text-sm font-medium">What it would not</h3>
          <ul className="mt-2 ml-5 list-disc space-y-1 text-sm leading-6 text-subtle">
            <li>no names, and no labels you typed</li>
            <li>no places, and no dates apart from that one year</li>
            <li>no answer to any question the interview asked</li>
            <li>nothing that can be turned back into a family line</li>
          </ul>
        </div>
      </div>

      <p className="mt-6 text-sm leading-6 text-subtle">
        The address <em>is</em> the code, so anyone who has the link can open
        it and there is no way to withdraw one.{" "}
        <Link href="/privacy" className="text-brand underline underline-offset-4">
          What that means in full
        </Link>
        .
      </p>

      {code === null ? (
        <button
          type="button"
          onClick={make}
          className={buttonClasses("secondary", "mt-6")}
        >
          Make a share code
        </button>
      ) : (
        <div className="mt-6 border-t border-border pt-6">
          <p className="font-mono text-sm break-all">{code}</p>
          <p className="mt-1 font-mono text-sm break-all text-subtle">
            {SITE_URL}/{code}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={copy}
              className={buttonClasses("secondary")}
            >
              Copy the link
            </button>
            <Link href={`/${code}`} className={buttonClasses("secondary")}>
              Open it
            </Link>
            <span aria-live="polite" className="text-sm text-muted">
              {copied === "done"
                ? "Copied."
                : copied === "failed"
                  ? "Could not reach the clipboard. Select the link above instead."
                  : null}
            </span>
          </div>
        </div>
      )}

      {refused === null ? null : (
        <p className="mt-4 text-sm leading-6 text-muted">{refused}</p>
      )}
    </section>
  );
}
