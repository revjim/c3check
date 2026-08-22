/**
 * A finished result as a short code, and the code back into a result.
 *
 * The third serialisation path, after the plain text in `report.ts` and the
 * markdown document in `markdown.ts`, and the only one that is meant to be
 * *published*. C3 applicants compare their situations constantly, in threads and
 * in shared spreadsheets, and today they do it in prose: "I am G3, born abroad,
 * my grandmother was born in Canada in 1921 but married an American in 1946".
 * That is slow to write, slow to read, and easy to get wrong. A code is one
 * link instead of a paragraph.
 *
 * **The code carries verdicts and never facts.** One letter per generation for
 * the paragraph that applied, the earliest generation's birth year, and a
 * version. Not the names, not the places, not the dates, and not a single one
 * of the answers a paragraph was decided on. Nothing in it can be turned back
 * into a family line, and `shareCode.test.ts` enforces that rather than
 * promising it, in the manner of `src/lib/gedcom/parse.test.ts`.
 *
 * **The verdicts are frozen, and the reasons are not.** A letter means what it
 * meant on the day the code was made, which is what the version marker is for.
 * The paragraph's own wording is looked up live from `RULES`, so a code opened
 * years later shows today's phrasing of the paragraph it named. The shared page
 * says both of those things out loud.
 *
 * Pure and clock-free, like `report.ts` and `markdown.ts`. Nothing here reads a
 * clock, so the same result always encodes to the same string.
 *
 * Every failure is a sentence for a person to read rather than a code, and
 * nothing throws: `parseLineDocument` in `markdown.ts` settled that shape for
 * input somebody chose off their own disk, and a code somebody was handed in a
 * message deserves the same.
 */

import type { ChainResult, Outcome, Paragraph, Status } from "@/lib/c3";

// ---------------------------------------------------------------------------
// The format
// ---------------------------------------------------------------------------

/**
 * The current format and vocabulary together.
 *
 * One number, not two, and the rule is: **bump it when either the shape of the
 * string or the meaning of a letter changes.** Two independent numbers would
 * buy a precision nobody needs yet and double the migration surface. Each
 * version owns a token table and a "rules as at" date, so a code made under
 * version 1 still renders with the meanings it was made under however far the
 * Act has moved since, and the shared page can say which vintage that was.
 */
export const SHARE_VERSION = 1;

/**
 * ```
 * <tokens><year><applicant?><check><check>v<version>
 *
 * koqqg1870syv1     the applicant is the last generation
 * koqqg18700tcv1    the applicant is G0, because descendants were added
 * ```
 *
 * Read right to left in spirit: the version comes off the end first, and only
 * then does its token table decide what the letters mean. The four-digit year
 * is what makes the digit run splittable at all, and the fields alternate
 * letters and digits either side of it, so no separator is needed.
 *
 * **The `[1-9]` is the whole of the year rule.** A year is four digits that do
 * not start with a zero, so 1000 to 9999, and nothing below asks whether it is
 * a plausible one. That is a tightening rather than a loosening: a boundary
 * that slipped one place left would have to spell `0187`, which no longer
 * parses at all.
 *
 * `v` separates the code from its version and is also a member of `A31`, so a
 * check character can be `v` as well. The parse stays deterministic because
 * the separator is the `v` followed by digits to the end of the string, and
 * `shareCode.test.ts` pins both spellings rather than leaving that argued.
 */
export const SHARE_CODE_PATTERN =
  /^([a-z]+)([1-9]\d{3})(\d*)([0-9a-z]{2})v(\d+)$/;

/**
 * A bound on work, and deliberately **not** a limit of the check scheme.
 *
 * Those are two different numbers doing two different jobs, and conflating
 * them is how this constant came to be 15. The checksum's strongest guarantee
 * runs out at 22 generations; past that it keeps every single-error guarantee
 * in full and catches anything worse with probability 1 - 1/961. That is a
 * horizon rather than a wall, it is documented on `checkCharactersFor` where
 * it belongs, and this cap is not there to rescue it.
 *
 * What this bounds is a render. `/[code]` is a dynamic segment with no caching
 * config, so every code is a cold server render: `generateMetadata` decodes,
 * the page decodes again, and `sharedChainRows` allocates a row per
 * generation. A crafted URL should not be able to ask for an unbounded one.
 *
 * 200 is about three times the longest line the year field can even describe:
 * anchored in 1000, at a minimum-plausible fifteen years a generation, that is
 * sixty-eight. Unreachable by any real family, and small enough to be cheap.
 *
 * Enforced in `encodeShareCode`, and in `decodeShareCode` **before the token
 * loop allocates anything** - a guard in the route would refuse the render
 * after the decode had already built the array. One number in one place, with
 * both ends agreeing, so the codec can never mint a code the page declines to
 * show and `src/app/[code]/page.tsx` needs to know nothing about it.
 */
export const MAX_GENERATIONS = 200;

/** What one generation's letter says happened to them. */
export type SharedOutcome =
  | { kind: "paragraph"; paragraph: Paragraph }
  /**
   * `qualifies` with no paragraph, which is a real state and never an error:
   * somebody who was already a citizen under the Canadian Citizenship Act, 1946
   * is a citizen, and a valid (q) parent, and no paragraph of section 3(1) as
   * it now reads describes them, because none needs to. See `classify.ts`.
   */
  | { kind: "former-act" }
  | { kind: "fails" }
  | { kind: "undetermined" }
  | { kind: "stopped" };

/** A whole shared line: what the code says, and nothing more than that. */
export type SharedLine = {
  version: number;
  /** One per generation, **oldest first, G0 leftmost**, as `statuses` is. */
  tokens: SharedOutcome[];
  /** The earliest generation's birth year. The only date in the code. */
  g0Year: number;
  /** Which generation the result is about. Not always the last one. */
  applicantIndex: number;
};

export type EncodedCode =
  | { ok: true; code: string }
  /** A sentence to put in front of the user, not a code. */
  | { ok: false; reason: string };

export type DecodedCode =
  | { ok: true; line: SharedLine }
  /** The same. */
  | { ok: false; reason: string };

// ---------------------------------------------------------------------------
// The token tables
// ---------------------------------------------------------------------------

/**
 * Every letter any version has ever used, in the order they were assigned.
 *
 * **Append-only, and never reordered.** A letter's position in this string
 * fixes its numeric value in the checksum - see `valueOf`, which shifts it
 * clear of the digits - so moving one silently invalidates every code already
 * in circulation. It is deliberately separate from the per-version tables
 * below: the checksum has to be verifiable before the version is known to mean
 * anything, because a mistyped version digit is exactly the case it exists to
 * catch.
 *
 * `abdgklmnopqr` are the twelve paragraphs of section 3(1) that this tool
 * assigns, which map to themselves; `stux` are the four outcomes that have no
 * paragraph. The letters section 3(1) uses for paragraphs this tool does not
 * classify under, `c e f h i j`, are left out on purpose, so that a version
 * that does start classifying under one of them can give it its own letter.
 */
const TOKEN_ORDER = "abdgklmnopqrstux";

type VersionTable = {
  /**
   * How the Act read when this version was written, frozen. Deliberately **not**
   * `ACT_AS_OF`: the whole point of recording a vintage is that it does not
   * move when the live one does.
   */
  rulesAsAt: string;
  /**
   * Letter to meaning. An explicit table rather than anything derived from
   * `CLASSIFIED_PARAGRAPHS`: that array's order is incidental, and deriving
   * from it would silently remap every code in the wild the day a paragraph is
   * added.
   */
  tokens: Record<string, SharedOutcome>;
};

const VERSION_1_TOKENS: Record<string, SharedOutcome> = {
  a: { kind: "paragraph", paragraph: "a" },
  b: { kind: "paragraph", paragraph: "b" },
  d: { kind: "paragraph", paragraph: "d" },
  g: { kind: "paragraph", paragraph: "g" },
  k: { kind: "paragraph", paragraph: "k" },
  l: { kind: "paragraph", paragraph: "l" },
  m: { kind: "paragraph", paragraph: "m" },
  n: { kind: "paragraph", paragraph: "n" },
  o: { kind: "paragraph", paragraph: "o" },
  p: { kind: "paragraph", paragraph: "p" },
  q: { kind: "paragraph", paragraph: "q" },
  r: { kind: "paragraph", paragraph: "r" },
  s: { kind: "former-act" },
  t: { kind: "fails" },
  u: { kind: "undetermined" },
  x: { kind: "stopped" },
};

export const VERSIONS: Record<number, VersionTable> = {
  1: { rulesAsAt: "15 December 2025", tokens: VERSION_1_TOKENS },
};

/** The date a version's letters were decided, or null for one we never wrote. */
export function rulesAsAtFor(version: number): string | null {
  return VERSIONS[version]?.rulesAsAt ?? null;
}

/** The inverse of a version's table, built once and checked by the tests. */
function letterFor(table: VersionTable, outcome: SharedOutcome): string | null {
  for (const [letter, value] of Object.entries(table.tokens)) {
    if (value.kind !== outcome.kind) continue;
    if (value.kind === "paragraph" && outcome.kind === "paragraph") {
      if (value.paragraph !== outcome.paragraph) continue;
    }
    return letter;
  }
  return null;
}

/** What one classified person's letter should be, or null if there is none. */
function outcomeOfStatus(status: Status): SharedOutcome | null {
  if (status.paragraph !== null) {
    return { kind: "paragraph", paragraph: status.paragraph };
  }
  switch (status.outcome) {
    case "qualifies":
      return { kind: "former-act" };
    case "fails":
      return { kind: "fails" };
    case "undetermined":
      return { kind: "undetermined" };
    case "stopped":
      return { kind: "stopped" };
    case "incomplete":
      // Chain-level, and `classify.ts` throws if it ever lands on a person.
      // There is nothing settled here to freeze into a code.
      return null;
  }
}

/** The plain outcome behind a token, for a caller that only needs the word. */
export function outcomeOf(token: SharedOutcome): Outcome {
  switch (token.kind) {
    case "paragraph":
    case "former-act":
      return "qualifies";
    case "fails":
      return "fails";
    case "undetermined":
      return "undetermined";
    case "stopped":
      return "stopped";
  }
}

// ---------------------------------------------------------------------------
// The check characters
// ---------------------------------------------------------------------------

/**
 * Thirty-one characters: the digits `2`-`9`, and the letters without `i`, `l`
 * and `o`.
 *
 * **Frozen, and never reordered**, in the manner of `TOKEN_ORDER` above: a
 * character's index in this string is the value it renders, so moving one
 * silently invalidates every code already written.
 *
 * Three things went into the choice. Those three letters are the ones a person
 * reads back as `1` and `0`, and the check sits immediately after a run of
 * digits, which is the worst possible place for a character that can be
 * misread as one. Thirty-one is prime, which is what makes the guarantees
 * below provable at all. And it is the smallest prime with room for the value
 * map: digits and token letters need disjoint ranges, that is 26 residues, and
 * the 23 letters this used to have could not hold them.
 */
const A31 = "23456789abcdefghjkmnpqrstuvwxyz";

const CHECK_MODULUS = A31.length;

/** Digits occupy 1..10, so the token letters start above them. */
const TOKEN_VALUE_BASE = 11;

/**
 * What one payload character is worth. The two shifts are the load-bearing
 * part, and each closes a hole this scheme used to have.
 *
 * - a digit `d` is worth `d + 1`, so 1 to 10
 * - a token letter at `TOKEN_ORDER` index `j` is worth `j + 11`, so 11 to 26
 *
 * **No value is ever zero**, so any single inserted or deleted character moves
 * the plain sum by something that is not a multiple of 31. A `0` used to be
 * worth nothing, which meant `koqqg1870yv1` and `koqqg18700yv1` - the same
 * five generations, the second saying the applicant is G0 - had the same check
 * and described different results. Deletion, one of the commonest retyping
 * errors, was undefended for the same reason.
 *
 * **The two ranges are disjoint**, so a token letter mistyped into a digit can
 * no longer land on the same value. That was the real cause of the old
 * boundary hole: `TOKEN_ORDER.indexOf("g") === 3 === Number("3")`, so
 * `koqqg1870` and `koqq31870` had *identical* value vectors. It was never a
 * string coincidence, and the year range that used to be here was patching the
 * symptom.
 */
function valueOf(char: string): number | null {
  if (char >= "0" && char <= "9") return Number(char) + 1;
  const index = TOKEN_ORDER.indexOf(char);
  return index === -1 ? null : index + TOKEN_VALUE_BASE;
}

/**
 * The whole code as numbers, in the order the check sums read them:
 * `[version, tokenCount, ...tokens, ...year, ...applicant]`.
 *
 * `tokenCount` is in the vector because the split between the letters and the
 * year is the only variable boundary in the grammar - the year is fixed-width,
 * the check is fixed-width, and the version is anchored by `v`. A boundary
 * that shifts moves the count by exactly one, which turns an otherwise
 * invisible slip into a two-position change.
 *
 * `version` is in the vector for a failure that does not exist yet but will.
 * Today `...v1` mistyped as `...v2` is caught only because `VERSIONS[2]` is
 * undefined; the day version 2 ships, that typo would decode cleanly under the
 * wrong token table and render wrong verdicts in silence. It costs one slot,
 * and it is read as a plain number without consulting any table, so the
 * checksum stays verifiable before the version is known to mean anything,
 * which is why `decodeShareCode` checks it before the table lookup.
 *
 * Null if any character has no value, which is itself a typo.
 */
function fieldValues(
  version: number,
  tokens: string,
  year: string,
  applicantDigits: string,
): number[] | null {
  const values = [version, tokens.length];
  for (const char of `${tokens}${year}${applicantDigits}`) {
    const value = valueOf(char);
    if (value === null) return null;
    values.push(value);
  }
  return values;
}

/**
 * A pair of positional sums over the whole code, as two characters.
 *
 * **It is a typo check and explicitly not a signature.** Anybody can compute
 * it, and it says nothing whatever about where a code came from. It exists
 * because every letter is valid in every position: without it `koqqg` mistyped
 * as `koqgg` decodes perfectly cleanly into a different, wrong family, and the
 * reader has no way at all of knowing.
 *
 * ```
 * v      = [ version, tokenCount, ...tokens, ...year, ...applicant ]
 * w_i    = (i mod 30) + 1                    cycles 1..30, never zero
 * c1     = sum(v_i)       mod 31             A31[c1]
 * c2     = sum(w_i * v_i) mod 31             A31[c2]
 * ```
 *
 * **What the second character buys is not the obvious thing.** `c2` alone
 * already catches every single substitution, and `c1` catches no transposition
 * ever, being order-blind. The pair matters because the columns `[1, w_i]`
 * over GF(31), with the `w_i` distinct, form a **distance-3 code**: every
 * pattern of at most two changed characters is detected. That covers double
 * substitutions, twin errors, jump transpositions, and - the one that matters
 * here - the boundary shift, which with `tokenCount` in the vector is a
 * two-position change and so is not reliably caught by one character. The
 * second character is what makes the old year range safe to delete.
 *
 * What is guaranteed, and where it stops:
 *
 * - **At any length up to the cap**: every single substitution, every single
 *   insertion, every single deletion, and every adjacent transposition. Those
 *   need only that no value is zero and that adjacent weights differ, which
 *   cyclic weights give however long the code is.
 * - **Up to 30 payload positions, which is 22 generations**: additionally
 *   every two-character error, including transpositions at any distance. This
 *   is where the weights stop being pairwise distinct, and it is a hard limit
 *   rather than a chosen one - 31 residues leave only 30 non-zero weights, so
 *   no scheme with two characters can reach further.
 * - **Beyond 22 generations**: the single-error guarantees still hold in full,
 *   and anything worse is caught with probability 1 - 1/961. The one named
 *   residual is a transposition of two unequal characters exactly 30 positions
 *   apart.
 *
 * 22 is that horizon; `MAX_GENERATIONS` is 200 and is a resource bound. The
 * two numbers are not the same number and neither rescues the other.
 *
 * Returns null if the code contains a character with no value, which is itself
 * a typo and reported as one.
 */
function checkCharactersFor(
  version: number,
  tokens: string,
  year: string,
  applicantDigits: string,
): string | null {
  const values = fieldValues(version, tokens, year, applicantDigits);
  if (values === null) return null;

  let plain = 0;
  let weighted = 0;
  for (const [index, value] of values.entries()) {
    plain += value;
    weighted += ((index % (CHECK_MODULUS - 1)) + 1) * value;
  }
  return A31[plain % CHECK_MODULUS] + A31[weighted % CHECK_MODULUS];
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

/**
 * A finished result as a code, or why it cannot become one.
 *
 * Reads `statuses` and `applicantIndex` and nothing else on the result: not a
 * label, not a birth date, not a fact, not an assumption. That is the privacy
 * property, and it is a property of this function rather than of a filter
 * applied afterwards.
 */
export function encodeShareCode(result: ChainResult): EncodedCode {
  const table = VERSIONS[SHARE_VERSION];
  if (table === undefined) {
    return {
      ok: false,
      reason:
        "This build of c3check has no token table for the version it is meant to write, so it cannot make a code.",
    };
  }

  const statuses = result.statuses;
  if (statuses.length === 0) {
    return {
      ok: false,
      reason:
        "There is nothing in this line to make a code from yet.",
    };
  }
  if (statuses.length > MAX_GENERATIONS) {
    return {
      ok: false,
      reason: `This line has ${statuses.length} generations in it, and a share code carries at most ${MAX_GENERATIONS}.`,
    };
  }

  let tokens = "";
  for (const status of statuses) {
    const outcome = outcomeOfStatus(status);
    if (outcome === null) {
      return {
        ok: false,
        reason:
          "One generation in this line has no settled answer yet, so there is nothing to freeze into a code.",
      };
    }
    const letter = letterFor(table, outcome);
    if (letter === null) {
      return {
        ok: false,
        reason:
          "This line contains an answer that this version of the share code has no letter for. That is a gap in c3check rather than anything wrong with your line; please report it.",
      };
    }
    tokens += letter;
  }

  // The only year rule there is, and it is the grammar's rather than a
  // plausibility judgement: a year has to be writable as four digits that do
  // not start with a zero, so 1000 onwards.
  const g0Year = Number(statuses[0].birthDate.slice(0, 4));
  if (!Number.isInteger(g0Year) || g0Year < 1000 || g0Year > 9999) {
    return {
      ok: false,
      reason: `The earliest generation in this line was born in ${statuses[0].birthDate.slice(0, 4)}, and a share code can only carry a four-digit year, from 1000 onwards. If that year is a typo, correcting it in the interview will produce a code.`,
    };
  }

  // `classifyChain` clamps this, so it is defensive: an index outside the line
  // would otherwise be written into a code that cannot be parsed back.
  if (
    !Number.isInteger(result.applicantIndex) ||
    result.applicantIndex < 0 ||
    result.applicantIndex >= statuses.length
  ) {
    return {
      ok: false,
      reason:
        "This result does not say which generation it is about, so there is nothing to point a code at.",
    };
  }

  // Omitted when the applicant is the last generation, which is the normal
  // case. It stops being the last one as soon as a descendant is added.
  const applicant =
    result.applicantIndex === statuses.length - 1
      ? ""
      : String(result.applicantIndex);

  const check = checkCharactersFor(
    SHARE_VERSION,
    tokens,
    String(g0Year),
    applicant,
  );
  if (check === null) {
    return {
      ok: false,
      reason:
        "c3check could not work out the check characters for this line, so it will not hand out a code it cannot verify.",
    };
  }

  return {
    ok: true,
    code: `${tokens}${g0Year}${applicant}${check}v${SHARE_VERSION}`,
  };
}

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

/**
 * Whether this text is shaped like a code at all.
 *
 * The counterpart of `looksLikeLineDocument` in `markdown.ts`, and it exists
 * for a sharper reason here: a `[code]` segment at the root of the site
 * swallows every unmatched single-segment path, so this is what tells
 * `/wp-admin` apart from a code somebody mistyped. The first deserves a 404 and
 * the second deserves an explanation, and only the caller can decide that.
 */
export function looksLikeShareCode(text: string): boolean {
  return SHARE_CODE_PATTERN.test(text);
}

/**
 * A pasted link, a code with a stray space, or a code shouted in capitals,
 * reduced to the code itself.
 *
 * People paste what they were sent, which is a whole URL more often than not.
 * Doing this in one place means the lookup form, the route and the tests all
 * agree about what counts as the same code.
 */
export function normaliseShareCode(text: string): string {
  let value = text.trim().toLowerCase();
  // A whole URL, or anything with a path in it: the code is the last segment.
  const cut = value.search(/[?#]/);
  if (cut !== -1) value = value.slice(0, cut);
  const segments = value.split("/").filter((segment) => segment.length > 0);
  return segments.length === 0 ? "" : segments[segments.length - 1];
}

const NOT_A_CODE =
  "That does not read as a c3check code. One looks like koqqg1870syv1: a letter for each generation, the earliest generation's birth year, two check characters, and the version it was made under.";

/** One result has exactly one spelling, or the link is not a stable address. */
const NOT_CANONICAL =
  "That code is written in a form c3check does not produce, so it cannot be read with any confidence. Open the original link again rather than retyping it.";

/**
 * What a code says, or why it says nothing.
 *
 * Never throws, and every refusal is a sentence. The input is a string somebody
 * was handed in a message and retyped, or a URL that arrived through three
 * chat clients, so the failure a reader is most likely to hit is a single
 * changed character, and the message for that one has to tell them what to do
 * about it.
 */
export function decodeShareCode(text: string): DecodedCode {
  const match = SHARE_CODE_PATTERN.exec(text);
  if (match === null) return { ok: false, reason: NOT_A_CODE };

  const [, tokens, year, applicantDigits, check, versionDigits] = match;

  if (versionDigits !== String(Number(versionDigits))) {
    return { ok: false, reason: NOT_CANONICAL };
  }
  const version = Number(versionDigits);

  // First of the three, and before anything is allocated per generation. See
  // `MAX_GENERATIONS`: a crafted 250-generation code is refused here rather
  // than after the decode has already built the array the page would render.
  if (tokens.length > MAX_GENERATIONS) {
    return {
      ok: false,
      reason: `That code carries ${tokens.length} generations, and a share code holds at most ${MAX_GENERATIONS}.`,
    };
  }

  // Ahead of the version table on purpose. The version is one of the values in
  // the sums, so `...v1` mistyped as `...v2` is caught here as the typo it is,
  // rather than surviving until version 2 exists and then decoding cleanly
  // under the wrong token table.
  const expected = checkCharactersFor(version, tokens, year, applicantDigits);
  if (expected === null || expected !== check) {
    return {
      ok: false,
      reason:
        "That code looks mistyped: its check characters do not match the rest of it, which means at least one character has been changed, dropped or swapped. Check it against the original rather than guessing, because a code with one letter wrong describes a different family and says nothing about it.",
    };
  }

  const table = VERSIONS[version];
  if (table === undefined) {
    return {
      ok: false,
      reason: `That code is from version ${version} of c3check, which this one does not know how to read. It cannot be shown honestly without knowing what its letters were meant to mean.`,
    };
  }

  const decoded: SharedOutcome[] = [];
  for (const letter of tokens) {
    const outcome = table.tokens[letter];
    if (outcome === undefined) {
      return {
        ok: false,
        reason: `That code contains the letter "${letter}", which version ${version} of c3check does not recognise as a paragraph or an outcome.`,
      };
    }
    decoded.push(outcome);
  }

  // No range check on the year, and there is nothing missing here: the
  // grammar's `[1-9]` is the whole rule, and what used to be a plausibility
  // test was covering for a checksum that could not see a boundary shift.
  const g0Year = Number(year);

  // Written only when the applicant is not the last generation, and never with
  // a leading zero, so that one result has exactly one code.
  if (
    applicantDigits !== "" &&
    applicantDigits !== String(Number(applicantDigits))
  ) {
    return { ok: false, reason: NOT_CANONICAL };
  }
  const applicantIndex =
    applicantDigits === "" ? decoded.length - 1 : Number(applicantDigits);
  if (applicantIndex >= decoded.length) {
    return {
      ok: false,
      reason:
        "That code points at a generation that is not in it, so it cannot be read as a family line.",
    };
  }
  if (applicantDigits !== "" && applicantIndex === decoded.length - 1) {
    return { ok: false, reason: NOT_CANONICAL };
  }

  return { ok: true, line: { version, tokens: decoded, g0Year, applicantIndex } };
}
