"use client";

/**
 * "Open a code someone sent you."
 *
 * Deliberately not part of /check/import. That screen restores *your own*
 * interview into a line you can edit, and a code cannot do that by design:
 * it carries conclusions and none of the facts they were drawn from. Putting
 * the two behind one control would imply a code round-trips, and the first
 * person to try it would think the tool had lost their answers.
 *
 * It decodes before it navigates, so an obvious typo produces the same sentence
 * the page would have shown without costing a page load. `useId` rather than a
 * fixed id, because three of these can be on one page.
 */

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { buttonClasses } from "@/components/button";
import { decodeShareCode, normaliseShareCode } from "@/lib/shareCode";

export function CodeLookup({ initial = "" }: { initial?: string }) {
  const id = useId();
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const code = normaliseShareCode(value);
    const decoded = decodeShareCode(code);
    if (!decoded.ok) {
      setError(decoded.reason);
      return;
    }
    setError(null);
    router.push(`/${code}`);
  }

  return (
    <form onSubmit={submit} noValidate>
      <label htmlFor={`${id}-code`} className="block font-medium">
        Open a code someone sent you
      </label>
      <p id={`${id}-hint`} className="mt-1 text-sm leading-6 text-subtle">
        A short code like <span className="font-mono">koqqg1870syv1</span>, or
        the whole link. It shows their result with the names, the places and the
        dates taken out.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <input
          id={`${id}-code`}
          name="code"
          type="text"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
          aria-describedby={
            error === null ? `${id}-hint` : `${id}-hint ${id}-error`
          }
          aria-invalid={error !== null}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          className="h-10 min-w-0 flex-1 rounded-full border border-border-control bg-transparent px-4 font-mono text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        />
        <button type="submit" className={buttonClasses("secondary")}>
          Open
        </button>
      </div>
      {/*
        Always mounted, never conditional: a paragraph that appears is a node a
        screen reader may or may not announce, and one that was already there
        and changed is announced reliably.
      */}
      <p
        id={`${id}-error`}
        role="status"
        aria-live="polite"
        className="mt-2 text-sm leading-6 text-muted empty:mt-0"
      >
        {error}
      </p>
    </form>
  );
}
