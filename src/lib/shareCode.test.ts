import { describe, expect, it } from "vitest";
import { classifyChain, CLASSIFIED_PARAGRAPHS } from "@/lib/c3";
import type { Person } from "@/lib/c3";
import {
  femaleAnchorChain,
  gcmsChain,
  modernAnchorChain,
  newfoundlandAfterUnionChain,
  newfoundlandBeforeUnionChain,
  overlapChain,
  postCifChain,
  unaskedAnchorChain,
  withFacts,
} from "@/lib/c3/fixtures";
import {
  MAX_GENERATIONS,
  SHARE_VERSION,
  VERSIONS,
  decodeShareCode,
  encodeShareCode,
  looksLikeShareCode,
  normaliseShareCode,
} from "@/lib/shareCode";

const FIXTURES: { name: string; chain: Person[] }[] = [
  { name: "gcmsChain", chain: gcmsChain },
  { name: "femaleAnchorChain", chain: femaleAnchorChain },
  { name: "modernAnchorChain", chain: modernAnchorChain },
  { name: "overlapChain", chain: overlapChain },
  { name: "newfoundlandBeforeUnionChain", chain: newfoundlandBeforeUnionChain },
  { name: "newfoundlandAfterUnionChain", chain: newfoundlandAfterUnionChain },
  { name: "postCifChain", chain: postCifChain() },
  { name: "unaskedAnchorChain", chain: unaskedAnchorChain },
  { name: "stoppedChain", chain: withFacts(gcmsChain, "g2", { adopted: true }) },
];

/** The code for a chain, or a failed expectation naming the reason. */
function code(chain: Person[], applicantIndex?: number): string {
  const encoded = encodeShareCode(
    classifyChain(chain, applicantIndex === undefined ? {} : { applicantIndex }),
  );
  expect(encoded.ok, encoded.ok ? "" : encoded.reason).toBe(true);
  return encoded.ok ? encoded.code : "";
}

/**
 * The codes the mutation sweeps run over.
 *
 * Several shapes rather than one, and the last of them has the applicant index
 * written out: that field changes the length of the payload and the position
 * of everything after it, so a sweep that never saw one would miss a whole
 * column of the weight cycle.
 */
function sweepCodes(): { name: string; value: string }[] {
  return [
    { name: "gcmsChain", value: code(gcmsChain) },
    { name: "modernAnchorChain", value: code(modernAnchorChain) },
    { name: "overlapChain", value: code(overlapChain) },
    {
      name: "an applicant index written out",
      value: code(postCifChain({ presenceDaysInCanada: 1095 }), 1),
    },
  ];
}

/** A straight line of `count` generations, the earliest born in `firstYear`. */
function longLine(count: number, firstYear: number): Person[] {
  const people: Person[] = [
    {
      id: "g0",
      label: "G0",
      birthDate: `${firstYear}-01-01`,
      birthRegion: "canada",
      facts: { ceasedBritishSubject: true },
    },
  ];
  for (let i = 1; i < count; i += 1) {
    people.push({
      id: `g${i}`,
      label: `G${i}`,
      birthDate: `${firstYear + i * 25}-01-01`,
      birthRegion: "outside",
    });
  }
  return people;
}

const MUTATION_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

describe("the token table", () => {
  it("has a token for every paragraph the classifier can assign", () => {
    // Fails the day a thirteenth paragraph joins `CLASSIFIED_PARAGRAPHS`
    // without anybody deciding what it does to a code, which is the point: a
    // paragraph with no letter would make every line containing it unshareable
    // and there would be no other warning.
    const tokens = VERSIONS[SHARE_VERSION].tokens;
    for (const paragraph of CLASSIFIED_PARAGRAPHS) {
      const found = Object.values(tokens).some(
        (token) => token.kind === "paragraph" && token.paragraph === paragraph,
      );
      expect(found, `3(1)(${paragraph})`).toBe(true);
    }
  });

  it("gives every letter one meaning, so no two verdicts collapse into one", () => {
    for (const [version, table] of Object.entries(VERSIONS)) {
      const meanings = Object.values(table.tokens).map((token) =>
        token.kind === "paragraph" ? `paragraph:${token.paragraph}` : token.kind,
      );
      expect(new Set(meanings).size, `version ${version}`).toBe(meanings.length);
    }
  });

  it("records the vintage of the rules each version was written against", () => {
    // Not `ACT_AS_OF`. A code opened in 2030 has to render with the meanings it
    // was made under, and this is where the page reads that date from.
    for (const [version, table] of Object.entries(VERSIONS)) {
      expect(table.rulesAsAt.length, `version ${version}`).toBeGreaterThan(8);
    }
  });
});

describe("encodeShareCode", () => {
  it("round-trips every fixture chain back to the same verdicts", () => {
    for (const { name, chain } of FIXTURES) {
      const result = classifyChain(chain);
      const decoded = decodeShareCode(code(chain));
      expect(decoded.ok, name).toBe(true);
      if (!decoded.ok) continue;
      expect(decoded.line.tokens.length, name).toBe(result.statuses.length);
      expect(decoded.line.applicantIndex, name).toBe(result.applicantIndex);
      expect(decoded.line.g0Year, name).toBe(
        Number(result.statuses[0].birthDate.slice(0, 4)),
      );
      for (const [index, status] of result.statuses.entries()) {
        const token = decoded.line.tokens[index];
        expect(
          token.kind === "paragraph" ? token.paragraph : null,
          `${name} G${index}`,
        ).toBe(status.paragraph);
      }
    }
  });

  it("writes the published GCMS cascade as its own paragraph letters", () => {
    // The whole legibility payoff: k -> o -> q -> q -> g is already how the
    // community writes a cascade, so the code reads as one.
    //
    // The check characters are worked out by hand from the spec rather than
    // copied out of the implementation, because an example computed by the
    // code it is meant to check proves nothing. The values are
    // `[version, tokenCount, ...tokens, ...year]`, so
    // `[1, 5, 15, 19, 21, 21, 14, 2, 9, 8, 1]`; `c1 = 116 = 31*3 + 23` and
    // `A31[23] = s`; `c2 = 649 = 31*20 + 29` and `A31[29] = y`.
    expect(code(gcmsChain)).toBe("koqqg1870syv1");
  });

  it("tells the applicant-last code from the applicant-G0 code", () => {
    // The regression that forced the whole scheme open. These two describe the
    // same five generations and different results, they are one inserted
    // character apart, and under the old value map they shared a check letter
    // because a `0` at the end of the payload was worth nothing at all. Both
    // strings are pinned literally: nothing weaker would have caught it.
    //
    // The second differs from the first only by the applicant digit, worth
    // `0 + 1 = 1` at weight 12, so `c1 = 117 -> A31[24] = t` and
    // `c2 = 661 -> A31[10] = c`.
    const last = code(gcmsChain);
    const g0 = code(gcmsChain, 0);
    expect(last).toBe("koqqg1870syv1");
    expect(g0).toBe("koqqg18700tcv1");

    const decodedLast = decodeShareCode(last);
    const decodedG0 = decodeShareCode(g0);
    expect(decodedLast.ok).toBe(true);
    expect(decodedG0.ok).toBe(true);
    if (!decodedLast.ok || !decodedG0.ok) return;
    expect(decodedLast.line.applicantIndex).toBe(4);
    expect(decodedG0.line.applicantIndex).toBe(0);
  });

  it("encodes identically twice", () => {
    // Nothing here reads a clock, so the same result is always the same string.
    for (const { name, chain } of FIXTURES) {
      expect(code(chain), name).toBe(code(chain));
    }
  });

  it("keeps the applicant's position when a descendant sits below them", () => {
    // The field exists for exactly this: `applicantIndex` stops being the last
    // generation as soon as a child is added to the line.
    const withChild = code(postCifChain({ presenceDaysInCanada: 1095 }), 1);
    const decoded = decodeShareCode(withChild);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.line.applicantIndex).toBe(1);
    expect(decoded.line.tokens).toHaveLength(3);
    // And it is written down only because it is not the last one.
    expect(withChild).not.toBe(code(postCifChain({ presenceDaysInCanada: 1095 })));
  });

  it("stays on a US keyboard and survives a URL path segment untouched", () => {
    for (const { name, chain } of FIXTURES) {
      const value = code(chain);
      expect(/^[a-z0-9]+$/.test(value), `${name}: ${value}`).toBe(true);
      expect(encodeURIComponent(value), name).toBe(value);
    }
  });

  it("carries nothing personal out of a line built entirely of markers", () => {
    // The privacy enforcement test. /privacy is allowed to say a code is
    // anonymous because of this, not because somebody remembered to make it so.
    const markers = [
      "Ermintrude",
      "Snodgrass-Fictional",
      "Llanfairpwllgwyngyll",
      "Moose Jaw, Saskatchewan",
    ];
    const line: Person[] = [
      {
        id: "g0",
        label: "Ermintrude Snodgrass-Fictional",
        birthDate: "1870-03-02",
        birthRegion: "canada",
        deathDate: "1946-08-14",
        facts: { ceasedBritishSubject: true },
      },
      {
        id: "g1",
        label: "Llanfairpwllgwyngyll Snodgrass-Fictional",
        birthDate: "1898-06-15",
        birthRegion: "outside",
        deathDate: "1967-05-04",
      },
      {
        id: "g2",
        label: "Moose Jaw, Saskatchewan",
        birthDate: "1921-09-30",
        birthRegion: "outside",
      },
    ];
    const value = code(line);

    for (const marker of markers) {
      expect(value.includes(marker), marker).toBe(false);
      expect(value.includes(marker.toLowerCase()), marker).toBe(false);
    }
    // No full date anywhere, and no birth year but the earliest one.
    expect(value.includes("0302")).toBe(false);
    expect(value.includes("18700302")).toBe(false);
    expect(value.includes("1898")).toBe(false);
    expect(value.includes("1921")).toBe(false);
    expect(value.includes("1967")).toBe(false);
    expect(value.includes("1946")).toBe(false);

    // And decoding reconstructs none of it: the whole decoded object, not just
    // the string, so a field added later cannot smuggle something back.
    const decoded = decodeShareCode(value);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    const serialised = JSON.stringify(decoded.line);
    for (const marker of markers) {
      expect(serialised.includes(marker), marker).toBe(false);
    }
    expect(serialised.includes("1898")).toBe(false);
    expect(serialised.includes("1921")).toBe(false);
    expect(serialised.includes("1870-03-02")).toBe(false);
    // The one year it does carry is still there, because that is the point.
    expect(decoded.line.g0Year).toBe(1870);
  });

  it("refuses a line with nothing settled in it, in a sentence", () => {
    // Both guards are defensive: `classifyChain` throws on an empty chain, and
    // `incomplete` is chain-level and never reaches a person. They are here
    // because an encoder that quietly emitted a code for either would be
    // publishing a verdict nobody ever reached.
    const real = classifyChain(gcmsChain);
    const empty = encodeShareCode({ ...real, statuses: [] });
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.reason.endsWith(".")).toBe(true);

    const unfinished = encodeShareCode({
      ...real,
      statuses: real.statuses.map((status, index) =>
        index === 2
          ? { ...status, outcome: "incomplete" as const, paragraph: null }
          : status,
      ),
    });
    expect(unfinished.ok).toBe(false);
    if (!unfinished.ok) expect(unfinished.reason.endsWith(".")).toBe(true);
  });

  it("carries a year from any century a code can name", () => {
    // The year field is four digits and that is the whole of the rule, so
    // every one of these has to survive the round trip. 1000 is the floor the
    // generation cap is sized against and 9999 is the ceiling the grammar
    // allows; the two in between are there so a boundary error shows up as a
    // pattern rather than a single failure.
    const real = classifyChain(gcmsChain);
    for (const year of [1000, 1066, 1870, 9999]) {
      const encoded = encodeShareCode({
        ...real,
        statuses: real.statuses.map((status, index) =>
          index === 0 ? { ...status, birthDate: `${year}-03-02` } : status,
        ),
      });
      expect(encoded.ok, `${year}`).toBe(true);
      if (!encoded.ok) continue;
      const decoded = decodeShareCode(encoded.code);
      expect(decoded.ok, `${year}: ${encoded.code}`).toBe(true);
      if (!decoded.ok) continue;
      expect(decoded.line.g0Year, `${year}`).toBe(year);
    }
  });

  it("refuses a year that cannot be written in four digits", () => {
    // The only year rule left, and it lives in the grammar: a year is four
    // digits that do not start with a zero. There is no plausibility test
    // anywhere, because the check characters now see a boundary shift.
    const real = classifyChain(gcmsChain);
    const ancient = encodeShareCode({
      ...real,
      statuses: real.statuses.map((status, index) =>
        index === 0 ? { ...status, birthDate: "0870-03-02" as const } : status,
      ),
    });
    expect(ancient.ok).toBe(false);
    if (!ancient.ok) expect(ancient.reason).toContain("0870");

    // And nothing can hand one in from the other side either.
    expect(looksLikeShareCode("koqqg0870syv1")).toBe(false);
  });

  it("carries a line as long as the year floor implies", () => {
    // Forty generations at twenty-five years each is what a line anchored in
    // 1000 and reaching the present actually looks like, and the old cap of
    // fifteen refused it. This is the test that ties the two limits together:
    // it fails if either the cap or the year floor regresses.
    const encoded = encodeShareCode(classifyChain(longLine(40, 1000)));
    expect(encoded.ok, encoded.ok ? "" : encoded.reason).toBe(true);
    if (!encoded.ok) return;
    const decoded = decodeShareCode(encoded.code);
    expect(decoded.ok, encoded.code).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.line.tokens).toHaveLength(40);
    expect(decoded.line.g0Year).toBe(1000);
    expect(decoded.line.applicantIndex).toBe(39);
  });

  it("refuses a line past the cap, in a sentence, from both ends", () => {
    // Encode and decode enforce the same number, so the codec can never mint a
    // code the page then declines to show. And the decoder refuses before it
    // allocates a token per generation, which is what keeps the cap out of
    // `src/app/[code]/page.tsx` entirely.
    const encoded = encodeShareCode(classifyChain(longLine(250, 1000)));
    expect(encoded.ok).toBe(false);
    if (!encoded.ok) {
      expect(encoded.reason).toContain(String(MAX_GENERATIONS));
      expect(encoded.reason.endsWith(".")).toBe(true);
    }

    const built = `${"k".repeat(250)}1000abv1`;
    expect(looksLikeShareCode(built), "still code-shaped").toBe(true);
    const decoded = decodeShareCode(built);
    expect(decoded.ok).toBe(false);
    if (decoded.ok) return;
    expect(decoded.reason).toContain("250");
    expect(decoded.reason).toContain(String(MAX_GENERATIONS));
    expect(decoded.reason.endsWith(".")).toBe(true);
  });
});

describe("decodeShareCode", () => {
  it("catches a single mistyped character, in every position", () => {
    // The reason the check exists: every letter is otherwise valid in every
    // position, so `koqqg` mistyped as `koqgg` would decode cleanly into a
    // different, wrong family and nobody would ever know.
    let tried = 0;
    for (const { name, value } of sweepCodes()) {
      for (let i = 0; i < value.length; i += 1) {
        for (const char of MUTATION_ALPHABET) {
          if (char === value[i]) continue;
          const mutated = value.slice(0, i) + char + value.slice(i + 1);
          if (!looksLikeShareCode(mutated)) continue;
          tried += 1;
          expect(
            decodeShareCode(mutated).ok,
            `${name}: ${value} -> ${mutated}`,
          ).toBe(false);
        }
      }
    }
    expect(tried, "mutations that were still code-shaped").toBeGreaterThan(200);
  });

  it("catches a single inserted character, at every position", () => {
    // The class the old scheme left wide open, because a `0` was worth nothing
    // and a longer payload could sum to the same thing. No value is zero now,
    // so an insertion always moves the plain sum.
    let tried = 0;
    for (const { name, value } of sweepCodes()) {
      for (let i = 0; i <= value.length; i += 1) {
        for (const char of MUTATION_ALPHABET) {
          const mutated = value.slice(0, i) + char + value.slice(i);
          if (!looksLikeShareCode(mutated)) continue;
          tried += 1;
          expect(
            decodeShareCode(mutated).ok,
            `${name}: ${value} -> ${mutated}`,
          ).toBe(false);
        }
      }
    }
    expect(tried, "insertions that were still code-shaped").toBeGreaterThan(50);
  });

  it("catches a single deleted character, at every position", () => {
    // Dropping a character while retyping is among the commonest errors there
    // is, and it was entirely undefended for the same reason insertion was.
    let tried = 0;
    for (const { name, value } of sweepCodes()) {
      for (let i = 0; i < value.length; i += 1) {
        const mutated = value.slice(0, i) + value.slice(i + 1);
        if (!looksLikeShareCode(mutated)) continue;
        tried += 1;
        expect(
          decodeShareCode(mutated).ok,
          `${name}: ${value} -> ${mutated}`,
        ).toBe(false);
      }
    }
    expect(tried, "deletions that were still code-shaped").toBeGreaterThan(10);
  });

  it("catches two adjacent characters swapped", () => {
    let tried = 0;
    for (const { name, value } of sweepCodes()) {
      for (let i = 0; i < value.length - 1; i += 1) {
        if (value[i] === value[i + 1]) continue;
        const swapped =
          value.slice(0, i) + value[i + 1] + value[i] + value.slice(i + 2);
        if (!looksLikeShareCode(swapped)) continue;
        tried += 1;
        expect(
          decodeShareCode(swapped).ok,
          `${name}: ${value} -> ${swapped}`,
        ).toBe(false);
      }
    }
    expect(tried, "transpositions that were still code-shaped").toBeGreaterThan(
      10,
    );
  });

  it("catches a letter mistyped as a digit, which moves the boundary rather than a value", () => {
    // The mutation the old single check letter was blind to: it left the
    // payload string identical and only moved where the year started, because
    // `TOKEN_ORDER.indexOf("g")` and `Number("3")` were the same number. It is
    // caught on the check now, with no year plausibility involved at all - the
    // string below reads as a birth in 3187, and that is no longer anybody's
    // business to judge.
    expect(looksLikeShareCode("koqq31870syv1"), "still code-shaped").toBe(true);
    const decoded = decodeShareCode("koqq31870syv1");
    expect(decoded.ok).toBe(false);
    if (decoded.ok) return;
    expect(decoded.reason).toContain("check characters");
    expect(decoded.reason).not.toContain("3187");
  });

  it("catches a mistyped version digit as the typo it is", () => {
    // The version is one of the values in the sums, so this is caught now
    // rather than surviving on the accident that `VERSIONS[2]` is undefined.
    // The day version 2 ships, that accident stops working and this code would
    // otherwise decode cleanly under the wrong token table. The assertion is
    // on the reason rather than on `ok`, so it keeps meaning that when it does.
    const mistyped = code(gcmsChain).replace(/v\d+$/, `v${SHARE_VERSION + 1}`);
    const decoded = decodeShareCode(mistyped);
    expect(decoded.ok, mistyped).toBe(false);
    if (decoded.ok) return;
    expect(decoded.reason).toContain("check characters");
    expect(decoded.reason).not.toContain("does not know how to read");
  });

  it("refuses a code from a version it has never heard of, with a sentence", () => {
    // Checksum-correct for version 99, so it reaches the version table rather
    // than stopping at the check. By hand: the values are
    // `[99, 5, 15, 19, 21, 21, 14, 2, 9, 8, 1]`, `c1 = 214 = 31*6 + 28` and
    // `A31[28] = x`, `c2 = 747 = 31*24 + 3` and `A31[3] = 5`.
    const decoded = decodeShareCode("koqqg1870x5v99");
    expect(decoded.ok).toBe(false);
    if (decoded.ok) return;
    expect(decoded.reason).toContain("99");
    expect(decoded.reason.endsWith(".")).toBe(true);
  });

  it("produces one spelling per result and refuses the others", () => {
    // A written-out applicant index that is already the last generation, and a
    // leading zero, are both readable and neither is what c3check writes. One
    // result has to have exactly one code or the link is not a stable address.
    //
    // Both carry their real check characters, worked out by hand, so they
    // reach the rule under test instead of being turned away at the checksum:
    // `...4` gives `c1 = 121 -> x` and `c2 = 709 -> w`, and `...04` gives
    // `c1 = 122 -> y` and `c2 = 726 -> f`.
    for (const variant of ["koqqg18704xwv1", "koqqg187004yfv1"]) {
      const decoded = decodeShareCode(variant);
      expect(decoded.ok, variant).toBe(false);
      if (decoded.ok) continue;
      expect(decoded.reason, variant).toContain("form c3check does not produce");
    }
  });

  it("reads a code whose check character is the separator letter", () => {
    // `v` separates the code from its version and is also a member of `A31`,
    // so it turns up as a check character too. The parse is deterministic,
    // because the separator is the `v` followed by digits to the end of the
    // string, but it is the one part of the grammar that is argued rather than
    // obvious, so both spellings are pinned. Computed by hand: `koqqg1007`
    // gives `c1 = 108 -> h` and `c2 = 584 -> v`, and `koqqg1972` gives
    // `c1 = 119 -> v` and `c2 = 680 -> y`.
    for (const [value, year] of [
      ["koqqg1007hvv1", 1007],
      ["koqqg1972vyv1", 1972],
    ] as const) {
      expect(looksLikeShareCode(value), value).toBe(true);
      const decoded = decodeShareCode(value);
      expect(decoded.ok, value).toBe(true);
      if (!decoded.ok) continue;
      expect(decoded.line.tokens, value).toHaveLength(5);
      expect(decoded.line.g0Year, value).toBe(year);
      expect(decoded.line.applicantIndex, value).toBe(4);
    }
  });

  it("tells a mangled code apart from a path that was never one", () => {
    // A root `[code]` segment swallows every unmatched single-segment path, so
    // this distinction is what decides between a 404 and an explanation.
    for (const path of ["sources", "privacy", "wp-admin", "favicon.ico", ""]) {
      expect(looksLikeShareCode(path), path).toBe(false);
    }
    expect(looksLikeShareCode("koqqg1870aav1"), "a mistyped code").toBe(true);
  });

  it("reads a whole pasted link as well as a bare code", () => {
    const valid = code(gcmsChain);
    for (const pasted of [
      `  ${valid}  `,
      valid.toUpperCase(),
      `https://c3check.com/${valid}`,
      `https://c3check.com/${valid}?utm_source=reddit`,
      `/${valid}`,
    ]) {
      const decoded = decodeShareCode(normaliseShareCode(pasted));
      expect(decoded.ok, pasted).toBe(true);
    }
  });

  it("explains itself rather than throwing, whatever it is handed", () => {
    const cases = [
      "",
      " ",
      "check",
      "favicon.ico",
      "koqqg1870",
      "1870v1",
      "koqqg1870syv0001",
      "0000syv1",
      "koqqg1870syv2",
      "kczqg1870syv1",
      "0 HEAD\n1 SOUR Ancestry\n0 @I1@ INDI\n",
      "k".repeat(5000),
    ];
    for (const text of cases) {
      const decoded = decodeShareCode(text);
      expect(decoded.ok, JSON.stringify(text.slice(0, 40))).toBe(false);
      if (decoded.ok) continue;
      // A sentence for a person to read, not a code.
      expect(decoded.reason.length, text.slice(0, 20)).toBeGreaterThan(20);
      expect(decoded.reason.endsWith("."), text.slice(0, 20)).toBe(true);
      expect(decoded.reason.includes(" "), text.slice(0, 20)).toBe(true);
    }
  });
});
