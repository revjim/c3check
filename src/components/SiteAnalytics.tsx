"use client";

/**
 * Page-view analytics, with the one address that carries anything redacted
 * before it is sent.
 *
 * A share code *is* the address of a shared result, so `/koqqg1870syv1` would
 * otherwise arrive at Vercel Web Analytics as a page path. Collapsing every one
 * of them to `/shared-code` in the reader's own browser keeps the promise
 * /privacy makes about analytics nearly intact: it can be told that a shared
 * code was opened, and never which one. The signal worth having is how many
 * people follow these links, and that survives.
 *
 * A client component only because `layout.tsx` is a Server Component and cannot
 * pass a function prop across the boundary.
 *
 * **This does not touch the host's own request log**, which is not reachable
 * from a browser and never will be. /privacy says so under "Hosting" rather
 * than leaving the redaction here to imply otherwise.
 */

import { Analytics } from "@vercel/analytics/next";
import { looksLikeShareCode, normaliseShareCode } from "@/lib/shareCode";

export function SiteAnalytics() {
  return (
    <Analytics
      beforeSend={(event) => {
        let url: URL;
        try {
          url = new URL(event.url);
        } catch {
          // An address that will not parse is not one we can vouch for.
          return null;
        }
        if (!looksLikeShareCode(normaliseShareCode(url.pathname))) return event;
        url.pathname = "/shared-code";
        url.search = "";
        return { ...event, url: url.toString() };
      }}
    />
  );
}
