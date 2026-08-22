/**
 * The sentences on /privacy that only a test keeps true.
 *
 * The policy enumerates the `localStorage` keys that exist and says there is no
 * third one; caching a generated code in the draft is the obvious-looking
 * optimisation, and it would falsify that sentence without touching the page
 * that makes it. It also describes what a share code holds, down to the number
 * of check characters, which is a sentence the codec can change out from under.
 *
 * Same shape as `src/isolation.test.ts` and `src/ascii.test.ts`: walk the tree
 * and fail loudly, in the manner /privacy already claims for the GEDCOM parser
 * and for third-party code.
 */

import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CONSENT_KEY, DRAFT_KEY } from "@/lib/site";

const SRC = fileURLToPath(new URL(".", import.meta.url));

function filesUnder(dir: string, extensions: string[]): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = `${dir}${entry.name}`;
    if (entry.isDirectory()) {
      out.push(...filesUnder(`${path}/`, extensions));
    } else if (extensions.some((ext) => entry.name.endsWith(ext))) {
      out.push(path);
    }
  }
  return out.sort();
}

const SOURCE = filesUnder(SRC, [".ts", ".tsx"]);

const PRIVACY = readFileSync(`${SRC}app/privacy/page.tsx`, "utf8");

/** Every argument a `localStorage` write is given, as written in the source. */
function storageWrites(text: string): string[] {
  return [
    ...text.matchAll(
      /localStorage\s*\.\s*(?:setItem|removeItem)\s*\(\s*([^,)]+)/g,
    ),
  ].map((match) => match[1].trim());
}

describe("what is stored on the device", () => {
  it("finds source to check", () => {
    // Guards the walk itself: a broken path would make every test below pass.
    expect(SOURCE.length).toBeGreaterThan(20);
  });

  it("still writes no third localStorage key", () => {
    // "That is the complete list. There is no third key." A share code is
    // recomputed from the result every time rather than cached, and this is
    // what stops that decision being quietly reversed.
    const allowed = ["DRAFT_KEY", "CONSENT_KEY"];
    let found = 0;
    for (const file of SOURCE) {
      if (file.endsWith("promises.test.ts")) continue;
      const text = readFileSync(file, "utf8");
      for (const written of storageWrites(text)) {
        found += 1;
        expect(allowed, `${label(file)} writes ${written}`).toContain(written);
      }
    }
    // Guards the matcher, not the code: a pattern that stopped matching would
    // make the assertion above pass by never running.
    expect(found, "localStorage writes found").toBeGreaterThanOrEqual(4);
  });

  it("names both of those keys on the page that enumerates them", () => {
    expect(PRIVACY).toContain("DRAFT_KEY");
    expect(PRIVACY).toContain("CONSENT_KEY");
    expect(PRIVACY).toContain("There is no third key");
    // And the constants themselves still say what the page says they say.
    expect(DRAFT_KEY.startsWith("c3check.")).toBe(true);
    expect(CONSENT_KEY.startsWith("c3check.")).toBe(true);
  });
});

describe("what the policy claims about sharing", () => {
  it("describes a share code where somebody would look for it", () => {
    expect(PRIVACY).toContain("Share codes");
    expect(PRIVACY).toContain("check characters");
    // The three things one carries, and the fact that nothing else is in it.
    expect(PRIVACY).toContain("It carries nothing else");
  });

  it("says plainly that the host's own log sees the address", () => {
    // The one disclosure a browser cannot redact away, so it has to be written
    // down rather than implied by the analytics paragraph above it.
    expect(PRIVACY).toContain("request log");
  });
});

function label(path: string): string {
  return path.startsWith(SRC) ? `src/${path.slice(SRC.length)}` : path;
}
