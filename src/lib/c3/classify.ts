/**
 * The fold: anchor to applicant, one generation at a time.
 *
 * Each person's status is a function of four things: their birth date, their
 * birthplace class resolved against that date, and the previous generation's
 * paragraph and effective date. That is what makes a line computable in a single
 * forward pass, and it is why the engine models a line and not a tree.
 *
 * Three conditions halt a chain rather than guess at it: adoption of someone
 * whose claim runs through a parent, any loss-and-restoration event, and a
 * person who holds citizenship by grant. Each returns a distinct reason and a
 * pointer to the provision.
 */

import {
  ACT_1947,
  ACT_1977,
  NFLD_UNION,
  isBefore,
  isOnOrAfter,
  isOnOrBefore,
  pivotFor,
  resolvePlace,
} from "./dates";
import type { IsoDate } from "./dates";
import { applyBars } from "./bars";
import { buildAdvisories } from "./advisory";
import { deemingProvisionFor, effectiveDateFor } from "./deeming";
import { DOCUMENTS } from "./documents";
import { FACTS, documentsFor, questionFor } from "./facts";
import { applyFirstGenerationLimit } from "./fgl";
import { orgIdFor } from "./orgIds";
import { outranks, resolvePrecedence } from "./precedence";
import { RULES } from "./rules";
import type { FormerActCitizenship, RuleContext } from "./rules";
import type {
  Amendment,
  Assumption,
  BirthplaceClass,
  ChainResult,
  FactId,
  Headline,
  MissingFact,
  Paragraph,
  Person,
  RuleTrace,
  Status,
  StopReason,
  UncertaintyFlag,
} from "./types";

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export type ClassifyOptions = {
  /**
   * Re-run the chain with each applied default inverted, to find which
   * assumptions actually carry the answer. On by default: a result that lists
   * forty assumptions without saying which three matter has told the reader
   * everything and nothing.
   *
   * Set false inside a re-run, which is the only place it should be false.
   */
  assessAssumptions?: boolean;
  /**
   * Which person in the chain the answer is about. Defaults to the last, which
   * is who it is for a chain that ends at the applicant.
   *
   * It stops being the last one as soon as the caller appends a child: the
   * engine happily classifies descendants, because each person's parent is
   * simply the entry before them, but it cannot guess whose answer is being
   * reported. Out-of-range values are clamped rather than trusted.
   */
  applicantIndex?: number;
};

/**
 * Classifies one line of descent.
 *
 * `people` runs oldest first; each person's parent is the entry before them.
 * Pure: no I/O, no system clock, no mutation of the input.
 */
export function classifyChain(
  people: Person[],
  options: ClassifyOptions = {},
): ChainResult {
  const applicantIndex = clampIndex(options.applicantIndex, people.length);
  const result = runChain(people, applicantIndex);
  if (options.assessAssumptions === false) return result;
  markDecisiveAssumptions(people, result, applicantIndex);
  return result;
}

function clampIndex(requested: number | undefined, length: number): number {
  const last = length - 1;
  if (requested === undefined || !Number.isInteger(requested)) return last;
  return Math.min(Math.max(requested, 0), last);
}

/**
 * The whole fold, and the only place the applicant is picked.
 *
 * The index belongs here rather than in `classifyChain` because
 * `markDecisiveAssumptions` re-runs this once per inverted default, forty-odd
 * times for a five-generation chain. Threading the index through the outer
 * result only would leave every one of those re-runs comparing the real
 * applicant against the youngest descendant, and stamp `decisive` wrongly on
 * every assumption in the line.
 */
function runChain(people: Person[], applicantIndex: number): ChainResult {
  if (people.length === 0) {
    throw new Error("A chain needs at least one person.");
  }

  const statuses: Status[] = [];
  for (let i = 0; i < people.length; i++) {
    statuses.push(classifyPerson(people[i], statuses[i - 1] ?? null, i));
  }

  const advisories = buildAdvisories(statuses);
  const applicant = statuses[applicantIndex];

  return {
    statuses,
    applicant,
    applicantIndex,
    headline: headlineFor(applicant, lacksAnchor(people, statuses)),
    advisories,
    // Keyed on the statement rather than the fact where there is no fact. The
    // aliveness assumption is made per date, and collapsing two dates into one
    // would hide half of what was assumed.
    assumptions: dedupe(
      statuses.flatMap((s) => s.assumptions),
      (a) => `${a.personId}:${a.factId ?? a.statement}`,
    ),
    missing: dedupe(statuses.flatMap((s) => s.missing), (m) => `${m.personId}:${m.factId}`),
    flags: statuses.flatMap((s) => s.flags),
  };
}

// ---------------------------------------------------------------------------
// One person
// ---------------------------------------------------------------------------

function classifyPerson(
  person: Person,
  parent: Status | null,
  index: number,
): Status {
  const label = person.label ?? `Generation ${index}`;
  const place = resolvePlace(person.birthRegion, person.birthDate);
  const pivot = pivotFor(place);
  const generationAbroad =
    place === "abroad" ? (parent?.generationAbroad ?? 0) + 1 : 0;

  const assumptions: Assumption[] = [];
  const assumed = new Set<string>();
  const trace: RuleTrace[] = [];
  const flags: UncertaintyFlag[] = [];
  const missingIds = new Set<FactId>();

  const recordAssumption = (factId: FactId | null, statement: string): void => {
    const key = factId ?? statement;
    if (assumed.has(key)) return;
    assumed.add(key);
    assumptions.push({
      personId: person.id,
      factId,
      statement: `${label}: ${statement}`,
      why: factId === null ? WHY_ALIVE : FACTS[factId].why,
      documents: factId === null ? DOCUMENTS["date-of-death"] : documentsFor(factId),
    });
  };

  const read = (id: FactId): boolean | number | undefined => {
    const stated = person.facts?.[id];
    if (stated !== undefined) return stated;
    const fallback = FACTS[id].defaultWhenUnasked;
    if (fallback === undefined) return undefined;
    recordAssumption(id, FACTS[id].defaultStatement ?? `assumed ${String(fallback)}`);
    return fallback;
  };

  const bool = (id: FactId): boolean | undefined => {
    const value = read(id);
    return typeof value === "boolean" ? value : undefined;
  };
  const num = (id: FactId): number | undefined => {
    const value = read(id);
    return typeof value === "number" ? value : undefined;
  };
  const aliveOn = (date: IsoDate): boolean => {
    if (person.deathDate === undefined) {
      recordAssumption(
        null,
        `no date of death was given, so they are assumed to have been alive on ${date}`,
      );
      return true;
    }
    return isOnOrAfter(person.deathDate, date);
  };

  const base = {
    personId: person.id,
    label,
    birthDate: person.birthDate,
    deathDate: person.deathDate ?? null,
    place,
    generationAbroad,
    trace,
    flags,
    assumptions,
    alternatives: [] as Paragraph[],
  };

  // --- Detect and stop -----------------------------------------------------

  const stop = detectStop(person, parent, place, label, bool);
  if (stop !== null) {
    trace.push({
      provision: stop.provision,
      sourceId: stop.sourceId,
      kind: "note",
      because: stop.detail,
    });
    return {
      ...base,
      outcome: "stopped",
      paragraph: null,
      effectiveDate: null,
      deemingProvision: null,
      via: null,
      remediedBy: null,
      became1947ActCitizen: false,
      became1949ActCitizen: false,
      ...NO_COUNTERFACTUAL,
      stopReason: stop,
      missing: [],
      orgId: null,
    };
  }

  // --- Derived: citizenship under the 1946 and 1952 Acts -------------------

  const formerAct = formerActCitizenship(person, place, pivot, bool, aliveOn, parent);
  for (const seed of formerAct.state === "citizen" ? (formerAct.flags ?? []) : []) {
    flags.push({ ...seed, personId: person.id });
  }
  const became1947ActCitizen =
    formerAct.state === "citizen" && formerAct.from === ACT_1947;
  const became1949ActCitizen =
    formerAct.state === "citizen" && formerAct.from === NFLD_UNION;

  const ctx: RuleContext = {
    person,
    label,
    birthDate: person.birthDate,
    place,
    pivot,
    generationAbroad,
    parent,
    parentUnresolved:
      parent !== null &&
      (parent.outcome === "undetermined" || parent.outcome === "stopped"),
    bool,
    num,
    aliveOn,
    formerAct,
  };

  // --- Derived: the "but for their death" counterfactuals ------------------

  // Subsections 3(1.2) to 3(1.4) all turn on the same question: set the death
  // aside, and would this person have been a citizen? So the counterfactual is
  // the ordinary calculation with aliveness suppressed. 3(1.3) frames it as the
  // 1946 Act coming into force "immediately before their death" rather than on
  // 1 January 1947, which comes to the same thing for every fact this engine
  // holds; the facts a family can answer are about the person, not the date.
  const counterfactual = deathBeforePivotCounterfactual(ctx);

  // --- Run every rule ------------------------------------------------------

  const matched: Paragraph[] = [];
  const unresolved: { paragraph: Paragraph; missing: FactId[] }[] = [];
  const rulePayload = new Map<
    Paragraph,
    { via?: string; effectiveOverride?: IsoDate }
  >();

  for (const rule of RULES) {
    const verdict = rule.test(ctx);
    switch (verdict.kind) {
      case "match":
        matched.push(rule.paragraph);
        rulePayload.set(rule.paragraph, {
          via: verdict.via,
          effectiveOverride: verdict.effectiveOverride,
        });
        trace.push({
          provision: rule.provision,
          sourceId: rule.sourceId,
          kind: "matched",
          because: verdict.because,
        });
        for (const seed of verdict.flags ?? []) {
          flags.push({ ...seed, personId: person.id });
        }
        break;
      case "unknown":
        unresolved.push({ paragraph: rule.paragraph, missing: verdict.missing });
        trace.push({
          provision: rule.provision,
          sourceId: rule.sourceId,
          kind: "unknown",
          because: verdict.because,
        });
        break;
      case "no":
        // Recorded but not surfaced by default: a full list of every paragraph
        // that did not apply is noise on a results page and gold in a bug report.
        trace.push({
          provision: rule.provision,
          sourceId: rule.sourceId,
          kind: "not-matched",
          because: verdict.because,
        });
        break;
    }
  }

  // --- Bars ----------------------------------------------------------------

  // Bars are applied to everything that is still in play, not only to what
  // matched. A paragraph left open for want of a fact is worth nothing if a bar
  // would have shut it off anyway, and if that were not accounted for, barring
  // the winner would resurrect it and make the person undetermined.
  const bars = applyBars(ctx, [
    ...matched,
    ...unresolved.map((u) => u.paragraph),
  ]);
  trace.push(...bars.traces);
  for (const id of bars.missing) missingIds.add(id);
  const live0 = matched.filter((p) => !bars.barred.includes(p));
  const stillOpen = unresolved.filter((u) => !bars.barred.includes(u.paragraph));
  let live = live0;

  // --- Precedence ----------------------------------------------------------

  let resolved = resolvePrecedence(live);
  trace.push(...resolved.traces);

  // --- The first-generation limit ------------------------------------------

  if (resolved.winner === "b") {
    const fgl = applyFirstGenerationLimit(ctx);
    trace.push(...fgl.traces);
    for (const id of fgl.missing) missingIds.add(id);
    if (fgl.blocked) {
      live = live.filter((p) => p !== "b");
      resolved = resolvePrecedence(live);
      trace.push(...resolved.traces);
    }
  }

  // --- Does anything still unresolved matter? ------------------------------
  //
  // A rule that could not be decided only makes the person undetermined if it
  // could still win. Paragraph (m) left open behind a settled (o) changes
  // nothing: 3(6.3) would supersede it either way.

  const winnerSoFar = resolved.winner;
  const material = stillOpen.filter(
    (u) => winnerSoFar === null || outranks(u.paragraph, winnerSoFar),
  );
  const immaterial = stillOpen.filter((u) => !material.includes(u));
  if (immaterial.length > 0 && winnerSoFar !== null) {
    trace.push({
      provision: "3(6.3)",
      sourceId: "citizenship-act",
      kind: "note",
      because: `paragraph ${immaterial
        .map((u) => `(${u.paragraph})`)
        .join(", ")} could not be decided on the facts given, but could not have changed the result, paragraph (${winnerSoFar}) takes precedence over ${
        immaterial.length === 1 ? "it" : "them"
      } in any event`,
    });
  }

  // Only the facts that could still change something are reported as gaps.
  // An open (m) behind a settled (o) is not a gap, it is a footnote.
  for (const u of material) for (const id of u.missing) missingIds.add(id);

  const missing: MissingFact[] = [...missingIds].map((id) => ({
    personId: person.id,
    factId: id,
    question: questionFor(id, label),
    why: FACTS[id].why,
    documents: documentsFor(id),
  }));

  // A parent-dependent rule left open by an unresolved ancestor names no fact of
  // its own (the gap is upstream), but it still makes this person undetermined.
  const undetermined = material.length > 0 || missing.length > 0;

  // --- Assemble ------------------------------------------------------------

  if (undetermined) {
    return {
      ...base,
      outcome: "undetermined",
      paragraph: null,
      effectiveDate: null,
      deemingProvision: null,
      via: null,
      remediedBy: null,
      became1947ActCitizen,
      became1949ActCitizen,
      ...counterfactual,
      stopReason: null,
      missing,
      orgId: null,
    };
  }

  if (resolved.winner === null) {
    // No paragraph. The person may still be a citizen, someone who simply
    // became one on 1 January 1947 under the 1946 Act and died before 1977 is,
    // and is a valid (q) parent, but no paragraph of s. 3(1) as it now reads
    // describes them.
    if (formerAct.state === "citizen") {
      trace.push({
        provision: "Canadian Citizenship Act, S.C. 1946, c. 15",
        sourceId: "canadian-citizenship-act-1946",
        kind: "note",
        because: `${formerAct.basis}. No paragraph of section 3(1) as it now reads describes them, because none needs to; they were already a citizen. Paragraph 3(1)(q) refers to exactly this person as a parent.`,
      });
      return {
        ...base,
        outcome: "qualifies",
        paragraph: null,
        effectiveDate: formerAct.from,
        deemingProvision: null,
        via: null,
        remediedBy: "pre-existing",
        became1947ActCitizen,
        became1949ActCitizen,
        ...counterfactual,
        stopReason: null,
        missing: [],
        orgId: null,
      };
    }
    const bridged = predeceasedNote(person, place, pivot, counterfactual);
    if (bridged !== null) trace.push(bridged);

    return {
      ...base,
      outcome: "fails",
      paragraph: null,
      effectiveDate: null,
      deemingProvision: null,
      via: null,
      remediedBy: null,
      became1947ActCitizen,
      became1949ActCitizen,
      ...counterfactual,
      stopReason: null,
      missing: [],
      orgId: null,
    };
  }

  const winner = resolved.winner;
  const payload = rulePayload.get(winner) ?? {};
  const effectiveDate =
    payload.effectiveOverride ?? effectiveDateFor(winner, person.birthDate);
  // Only cite 3(7) where 3(7) did the work. An ordinary (d) was simply already a
  // citizen, and 3(7)(b), which the deeming map records against (d), reaches
  // only a (d) who lost citizenship by grant and resumed it. Citing it here
  // would put a provision in the trace that does not apply to this person.
  const deemingProvision =
    payload.effectiveOverride === undefined ? deemingProvisionFor(winner) : null;
  const remediedBy = amendmentFor(winner, generationAbroad, parent);

  if (deemingProvision !== null && effectiveDate !== null) {
    trace.push({
      provision: deemingProvision,
      sourceId: "citizenship-act",
      kind: "note",
      because: `citizenship takes effect from ${effectiveDate}${
        effectiveDate === person.birthDate ? ", the moment of birth" : ""
      }`,
    });
  }
  if (payload.via !== undefined) {
    trace.push({
      provision: payload.via,
      sourceId: "citizenship-act",
      kind: "note",
      because: `the claim carries past a parent's death by subsection ${payload.via}`,
    });
  }

  return {
    ...base,
    alternatives: resolved.alternatives,
    outcome: "qualifies",
    paragraph: winner,
    effectiveDate,
    deemingProvision,
    via: payload.via ?? null,
    remediedBy,
    // Deliberately not widened to "anyone deemed a citizen as of 1947-01-01".
    // Paragraph (q)'s parent test is literal, and the reading that extends it to
    // a deemed parent is IRCC guidance rather than statute, the (q) rule keeps
    // the two apart so the trace can say which one it used.
    became1947ActCitizen,
    became1949ActCitizen,
    ...counterfactual,
    stopReason: null,
    missing: [],
    orgId: orgIdFor(winner, generationAbroad, person.birthDate),
  };
}


// ---------------------------------------------------------------------------
// Detect and stop
// ---------------------------------------------------------------------------

function detectStop(
  person: Person,
  parent: Status | null,
  place: BirthplaceClass,
  label: string,
  bool: (id: FactId) => boolean | undefined,
): StopReason | null {
  if (parent !== null && parent.outcome === "stopped") {
    return {
      id: "ancestor-stopped",
      personId: person.id,
      title: "An earlier generation could not be classified",
      detail: `${label}'s claim runs through ${parent.label}, whose own status this tool declines to work out. Nothing below that point can be classified either.`,
      provision: parent.stopReason?.provision ?? "3(1)",
      sourceId: parent.stopReason?.sourceId ?? "citizenship-act",
    };
  }

  // Only where the claim runs through a parent, which is only ever a birth
  // abroad. Every parentage-dependent rule in `rules.ts` opens by requiring
  // `place === "abroad"`, and the paragraphs a birth in Canada or in pre-union
  // Newfoundland can reach, (a), (k) and (l), never read the parent at all.
  // Someone born in Canada is a citizen because of where they were born; who
  // raised them does not enter into it, and neither does it enter into their
  // own children's claims, which run through *their* parenthood rather than
  // through their adoption. Stopping such a line reported a dead end where the
  // Act has none.
  //
  // The place test comes first so the fact is read only where it could matter,
  // for the same reason paragraph (k) defers `naturalizedInCanada`: otherwise
  // every Canadian-born anchor collects an assumption that changed nothing, and
  // the interview puts a question whose answer it will discard.
  if (place === "abroad" && bool("adopted") === true) {
    return {
      id: "adoption",
      personId: person.id,
      title: "Adoption in the line",
      detail: `${label} was adopted. Citizenship for an adopted person runs through a grant under section 5.1 and takes effect from the date of the grant, not retroactively, a different mechanism from the descent this tool follows, and one that needs a different application form. An adoptee part-way up a line also breaks the descent logic entirely, so the chain stops here.`,
      provision: "3(1)(c.1), s. 5.1",
      sourceId: "citizenship-act",
    };
  }

  if (bool("lostAndRestored") === true) {
    return {
      id: "loss-and-restoration",
      personId: person.id,
      title: "Citizenship was lost and later restored",
      detail: `${label} lost Canadian citizenship and later had it back, whether under the former section 8 retention rule, a resumption, or a later grant. That is paragraph (f), (h), (i) or (j) territory. Those paragraphs run on their own timeline, with effective dates keyed to when the person ceased to be a citizen rather than to their birth, and this tool stops rather than guess at them. The interview asks about it because subsections 3(2.1) to 3(2.5) turn on it.`,
      provision: "3(1)(f), (h), (i), (j)",
      sourceId: "citizenship-act",
    };
  }

  if (bool("citizenshipByGrant") === true && bool("renouncedCitizenship") !== true) {
    return {
      id: "citizen-by-grant",
      personId: person.id,
      title: "Already a citizen by grant",
      detail: `${label} holds Canadian citizenship by grant. A grant takes effect from the date it is made, going forward. This tool answers a different question, which paragraph already makes someone a citizen, retroactively, by operation of law, and has nothing to add for someone who is a citizen under paragraph 3(1)(c) or (c.1) already.`,
      provision: "3(1)(c), 3(1)(c.1)",
      sourceId: "citizenship-act",
    };
  }

  return null;
}

// ---------------------------------------------------------------------------
// Citizenship under the former Act
// ---------------------------------------------------------------------------

/**
 * The last birth date that was *not* a minor's on 1 January 1947.
 *
 * Section 2(l) of the 1946 Act defines a minor as a person who has not attained
 * twenty-one years. Someone born on 1 January 1926 attained twenty-one on the
 * commencement date itself, so the boundary is inclusive on this side of it.
 */
const MINOR_ON_COMMENCEMENT = "1926-01-01" as IsoDate;

const WHY_ALIVE =
  "Several paragraphs describe a person's status *on* a particular date, 1 January 1947 or 1 April 1949, which someone who had already died cannot have had.";

function formerActCitizenship(
  person: Person,
  place: "canada" | "newfoundland" | "abroad",
  pivot: IsoDate,
  bool: (id: FactId) => boolean | undefined,
  aliveOn: (date: IsoDate) => boolean,
  parent: Status | null,
): FormerActCitizenship {
  const birth = person.birthDate;

  if (place === "canada") {
    if (isOnOrAfter(birth, ACT_1977)) {
      return {
        state: "not-citizen",
        why: "born on or after 15 February 1977, after the current Act replaced the former one",
      };
    }
    if (isOnOrAfter(birth, ACT_1947)) {
      return {
        state: "citizen",
        from: birth,
        basis: `born in Canada on ${birth}, and so a citizen from birth under the Canadian Citizenship Act then in force`,
      };
    }
    const ceased = bool("ceasedBritishSubject");
    if (ceased === undefined) {
      return {
        state: "unknown",
        missing: ["ceasedBritishSubject"],
        why: "whether they were still a British subject on 1 January 1947 is not known, and it decides whether they became a citizen that day or fall into paragraph (k)",
      };
    }
    if (ceased) {
      return {
        state: "not-citizen",
        why: "ceased to be a British subject before 1947, and so did not become a citizen when the Canadian Citizenship Act came into force",
      };
    }
    if (!aliveOn(ACT_1947)) {
      return {
        state: "not-citizen",
        why: "died before 1 January 1947. The 1946 Act made citizens of people who were British subjects immediately before that day; dying is not the same as ceasing to be one, so paragraph (k) does not reach them either",
      };
    }
    return {
      state: "citizen",
      from: ACT_1947,
      basis: `born in Canada, still a British subject on 1 January 1947, and so a natural-born citizen on that day under section 4(a) of the Canadian Citizenship Act, S.C. 1946, c. 15`,
    };
  }

  if (place === "newfoundland") {
    const ceased = bool("ceasedBritishSubject");
    if (ceased === undefined) {
      return {
        state: "unknown",
        missing: ["ceasedBritishSubject"],
        why: "whether they were still a British subject on 1 April 1949 is not known, and it decides whether they became a citizen at the union or fall into paragraph (l)",
      };
    }
    if (ceased) {
      return {
        state: "not-citizen",
        why: "ceased to be a British subject before 1 April 1949, and so did not become a citizen at the union",
      };
    }
    if (!aliveOn(NFLD_UNION)) {
      return {
        state: "not-citizen",
        why: "died before 1 April 1949, so was not made a citizen when the Newfoundland provisions were added to the Canadian Citizenship Act",
      };
    }
    return {
      state: "citizen",
      from: NFLD_UNION,
      basis: `born in Newfoundland and Labrador, still a British subject on 1 April 1949, and so a citizen on that day under section 44A of the Canadian Citizenship Act`,
    };
  }

  // Born abroad. Two different sections, and the birth date picks which.
  //
  // Section 5 reaches a birth *after* the Act came into force, and makes the
  // person a citizen from birth where the birth was registered, s. 5(b)(ii).
  // Section 4(b) is the only operation-of-law route for a birth *before* that
  // day, and it has no registration limb at all: it asks about the parent's
  // status at the birth and about the person's own position on 1 January 1947.
  //
  // Running one registration test across both eras was wrong in a way that
  // changed answers rather than only wording. It made 1947 citizens of people
  // section 5 never reached, and paragraphs (o) to (r) each exclude anyone who
  // "did not become a citizen on that day", so it moved them out of (q) and
  // into (d).
  if (isOnOrAfter(birth, ACT_1947)) {
    if (bool("birthAbroadRegistered") === true) {
      return {
        state: "citizen",
        from: birth,
        basis: `born outside Canada on ${birth} with the birth registered under the Canadian Citizenship Act then in force, section 5(b)(ii) of S.C. 1946, c. 15 and its successor in the 1952 consolidation, and so a citizen from birth`,
      };
    }
  } else {
    const fourB = sectionFourB(birth, bool, aliveOn, parent);
    if (fourB !== null) return fourB;
  }
  // Domicile on the pivot date can only matter for someone alive before it.
  if (
    isBefore(birth, pivot) &&
    bool("canadianDomicileOnPivot") === true &&
    aliveOn(pivot)
  ) {
    return {
      state: "citizen",
      from: pivot,
      basis: `a British subject with Canadian domicile on ${pivot}, and so a citizen on that day under paragraph 9(1)(b) of the Canadian Citizenship Act, S.C. 1946, c. 15`,
    };
  }
  return {
    state: "not-citizen",
    why: isBefore(birth, ACT_1947)
      ? "born outside Canada before 1947, and section 4(b) of the 1946 Act is not established on the facts given: it needed a parent born in Canada, or one with Canadian domicile at the birth, and needed this person to be either a minor or landed for permanent residence on 1 January 1947"
      : "born outside Canada, with no registration of the birth under the former Act and no Canadian domicile on the relevant date",
  };
}

/**
 * Section 4(b) of the Canadian Citizenship Act, S.C. 1946, c. 15: a person born
 * outside Canada before the Act came into force is a natural-born citizen if
 *
 *   - their parent (i) was born in Canada and had not become an alien by the
 *     time of this birth, or (ii) was a British subject with Canadian domicile
 *     at the time of this birth; and
 *   - at the commencement of the Act they had not themselves become an alien; and
 *   - at the commencement they had either been lawfully admitted to Canada for
 *     permanent residence or were still a minor, which s. 2(l) puts at under 21.
 *
 * Returns null, not `not-citizen`, where a limb fails: section 9(1) has still to
 * be tried, and "section 4(b) does not reach them" is not "they were not a
 * citizen".
 *
 * **Conservative on purpose.** Where a limb cannot be established the section is
 * not claimed and the person falls through to paragraph (q), which is the
 * paragraph the current Act wrote for the people section 4(b) missed. Both
 * answers make them a citizen, so the cost of under-claiming is the paragraph
 * rather than the verdict, and (q) carries the 3(2.1) and 3(2.5) bars while (d)
 * carries neither. That asymmetry is why this leans the way it does.
 */
function sectionFourB(
  birth: IsoDate,
  bool: (id: FactId) => boolean | undefined,
  aliveOn: (date: IsoDate) => boolean,
  parent: Status | null,
): FormerActCitizenship | null {
  // Cheapest first, and every one of these is free of a question.
  if (!aliveOn(ACT_1947)) return null;

  // Limb (i). Read off the line rather than asked: a parent born in Canada who
  // became a citizen on 1 January 1947 had plainly not become an alien by then,
  // and so had not become one at the earlier birth either. The converse does not
  // hold, a parent who naturalised away *after* this birth still satisfies (i)
  // on its own words, and this misses them. That is the safe direction.
  const parentBornInCanada =
    parent !== null && parent.place === "canada" && parent.became1947ActCitizen;

  // Limb (ii) is a fact about the parent on the day of this birth, which no
  // answer about the pivot date can supply. Only read where (i) has failed.
  const parentDomiciled = !parentBornInCanada && bool("parentDomiciledAtBirth") === true;

  if (!parentBornInCanada && !parentDomiciled) return null;

  // "or is a minor", s. 2(l): has not attained twenty-one years. Someone born on
  // 1 January 1926 attained 21 on the commencement date itself and is outside it.
  const minorAtCommencement = !isOnOrBefore(birth, MINOR_ON_COMMENCEMENT);
  if (!minorAtCommencement && bool("admittedForPRBefore1947") !== true) return null;

  // Last, because it is the only one that can make a person undetermined, and
  // asking it of everyone born abroad before 1947 would be noise: it decides
  // nothing unless the limbs above are already satisfied.
  const ceased = bool("ceasedBritishSubject");
  if (ceased === undefined) {
    return {
      state: "unknown",
      missing: ["ceasedBritishSubject"],
      why: "whether they had become an alien by 1 January 1947 is not known, and section 4(b) of the 1946 Act turns on it: it decides whether they were themselves a citizen that day, and so whether they are a (d) or a (q)",
    };
  }
  if (ceased) return null;

  const via = parentBornInCanada
    ? `a parent born in Canada who had not become an alien`
    : `a parent who was a British subject with Canadian domicile at the time`;
  const closing = minorAtCommencement
    ? "was still a minor on 1 January 1947"
    : "had been lawfully admitted to Canada for permanent residence by 1 January 1947";
  return {
    state: "citizen",
    from: ACT_1947,
    basis: `born outside Canada on ${birth} to ${via}, ${closing}, and had not become an alien by then, and so a natural-born citizen on that day under section 4(b) of the Canadian Citizenship Act, S.C. 1946, c. 15`,
    flags: [
      {
        id: "parent-line",
        title: "Section 4(b) names the father, not either parent",
        detail:
          'Section 4(b) of the 1946 Act runs through "his father, or in the case of a person born out of wedlock, his mother". This tool follows a line rather than a family, and treats the parent in the line as the parent that section speaks of. Where the claim runs through a mother who was married at the birth, the section on its own words did not reach the child, and the answer here is more generous than the 1946 Act was. It changes which paragraph applies, (d) rather than (q), not whether the person is a citizen.',
        sourceId: "canadian-citizenship-act-1946",
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// "But for their death"
// ---------------------------------------------------------------------------

/** What subsections 3(1.2) to 3(1.4) need to know about a predeceased ancestor. */
type DeathCounterfactual = {
  wouldHave1947ActCitizen: boolean;
  wouldHave1949ActCitizen: boolean;
  wouldHaveParagraphs: Paragraph[];
};

const NO_COUNTERFACTUAL: DeathCounterfactual = {
  wouldHave1947ActCitizen: false,
  wouldHave1949ActCitizen: false,
  wouldHaveParagraphs: [],
};

/** Subsection 3(1.2): "would have been a citizen under any of paragraphs (1)(k) to (n)". */
const K_TO_N: Paragraph[] = ["k", "l", "m", "n"];

/**
 * Set the death aside and ask the ordinary questions again.
 *
 * Three of the "citizen despite death of parent" subsections turn on a
 * counterfactual about the *parent*, not the applicant: 3(1.2) asks whether the
 * parent would have been a citizen under paragraphs (k) to (n), and 3(1.3) and
 * 3(1.4) whether they would have become a citizen on 1 January 1947 or 1 April
 * 1949. Without this the engine could never answer, because the death is
 * exactly what stops (d), (m), (n) and the 1946 Act reaching them, and so the
 * bridges written to carry the claim past a death were unreachable in the cases
 * they were written for.
 *
 * 3(1.3) puts it as the 1946 Act coming into force "immediately before their
 * death" rather than on 1 January 1947. For every fact this engine holds that
 * comes to the same thing: the questions are about the person, whether they
 * were born in Canada and whether they were still a British subject, and none
 * of them moves with the date.
 *
 * Nothing here is recorded against the person's own outcome. IRCC's longstanding
 * position, restated at ATIP p. 133, is that "deceased persons cannot be
 * Canadian citizens nor acquire Canadian citizenship", and these subsections do
 * not disturb it. They make the *descendant* a citizen, which is the only place
 * the result is used.
 */
function deathBeforePivotCounterfactual(ctx: RuleContext): DeathCounterfactual {
  const death = ctx.person.deathDate;
  if (death === undefined || !isBefore(death, ctx.pivot)) return NO_COUNTERFACTUAL;

  const alive = () => true;
  const formerAct = formerActCitizenship(
    ctx.person,
    ctx.place,
    ctx.pivot,
    ctx.bool,
    alive,
    ctx.parent,
  );
  const asIfAlive: RuleContext = { ...ctx, aliveOn: alive, formerAct };

  // Paragraph (k) needs no counterfactual, it already describes someone who did
  // not become a citizen in 1947, so a (k) who died first is still a (k) and is
  // here only because 3(1.2) names the whole range.
  const matched = RULES.filter(
    (rule) =>
      K_TO_N.includes(rule.paragraph) && rule.test(asIfAlive).kind === "match",
  ).map((rule) => rule.paragraph);

  // A bar is not suspended by the counterfactual. Someone who made a declaration
  // of alienage "would have been a citizen" in no sense the Act recognises, and
  // letting the death bridges step over 3(2.1) would revive every line the bar
  // is there to end.
  const { barred } = applyBars(asIfAlive, matched);

  return {
    wouldHave1947ActCitizen:
      formerAct.state === "citizen" && formerAct.from === ACT_1947,
    wouldHave1949ActCitizen:
      formerAct.state === "citizen" && formerAct.from === NFLD_UNION,
    wouldHaveParagraphs: matched.filter((p) => !barred.includes(p)),
  };
}

/**
 * Whether a person no paragraph describes is one of the deaths the Act bridges.
 *
 * Exported because the report and the results page both have to say it. A card
 * reading "no paragraph applies" against the anchor of the whole claim is true
 * and, on its own, actively misleading.
 */
export function carriedPastDeath(status: Status): boolean {
  return (
    status.outcome === "fails" &&
    status.deathDate !== null &&
    (status.wouldHave1947ActCitizen ||
      status.wouldHave1949ActCitizen ||
      status.wouldHaveParagraphs.length > 0)
  );
}

/**
 * The line a predeceased ancestor's own reasoning carries.
 *
 * Someone born in Canada who kept British subject status and died before the
 * pivot date is described by nothing: not (d), which asks whether they were a
 * citizen immediately before 15 February 1977; not (m) or (n), which describe a
 * status held *on* the pivot date; not (k), because dying is not ceasing to be
 * a British subject. Assigning them no paragraph is right, and it is IRCC's own
 * position, at ATIP p. 133: "deceased persons cannot be Canadian citizens nor
 * acquire Canadian citizenship".
 *
 * But that person is usually the anchor the whole claim rests on, and a bare
 * "no paragraph applies" against them reads as though the line stopped there.
 * It does not: subsections 3(1.2) to 3(1.4) were written for this exact death.
 * Their existence is also the answer to the standing argument that such a
 * person is a (d) posthumously. If they were, Parliament would have had nothing
 * to write these subsections about; 3(1.3) says in terms that the parent "died
 * before January 1, 1947 and did not become a citizen on that day".
 */
function predeceasedNote(
  person: Person,
  place: BirthplaceClass,
  pivot: IsoDate,
  counterfactual: DeathCounterfactual,
): RuleTrace | null {
  const death = person.deathDate;
  if (death === undefined) return null;

  const bridge = counterfactual.wouldHave1947ActCitizen
    ? { provision: "3(1.3)", child: "q" }
    : counterfactual.wouldHave1949ActCitizen
      ? { provision: "3(1.4)", child: "r" }
      : counterfactual.wouldHaveParagraphs.length > 0
        ? {
            provision: "3(1.2)",
            child: counterfactual.wouldHaveParagraphs.some(
              (p) => p === "l" || p === "n",
            )
              ? "p"
              : "o",
          }
        : null;
  if (bridge === null) return null;

  const where = place === "newfoundland" ? "Newfoundland" : "Canada";

  return {
    provision: bridge.provision,
    sourceId: "citizenship-act",
    kind: "note",
    because: `died on ${death}, before ${pivot}, and no paragraph of section 3(1) as it now reads describes a person who did: paragraph (d) asks whether they were a citizen immediately before 15 February 1977, and paragraphs (m) and (n) describe a status held on the pivot date itself. Citizenship is not conferred on someone after their death, and this tool does not pretend otherwise. It is not the end of the line either. Subsection ${bridge.provision} was written for this death: it asks whether they would have been a citizen but for it, and the answer here is yes, so a child born outside ${where} before ${pivot} is a citizen under paragraph (${bridge.child}) in spite of it.`,
  };
}

// ---------------------------------------------------------------------------
// Which amendment did the work
// ---------------------------------------------------------------------------

/**
 * Feeds the advisory layer: IRCC's processing pause and its second excluded
 * cohort both turn on *which* amending Act put a given ancestor inside s. 3(1).
 *
 * The rule is: the amendment that introduced the paragraph, unless the paragraph
 * only becomes available to this person because C-3 removed the first-generation
 * limit (a (b) or (g) in the second generation abroad, or a (q)/(r) whose own
 * parent is a (q)/(r)), in which case it is C-3.
 */
function amendmentFor(
  paragraph: Paragraph,
  generationAbroad: number,
  parent: Status | null,
): Amendment {
  switch (paragraph) {
    case "a":
    case "d":
    case "e":
    case "c":
    case "c.1":
      return "pre-existing";
    case "b":
      return generationAbroad >= 2 ? "c-3" : "pre-existing";
    case "g":
    case "h":
      return generationAbroad >= 2 ? "c-3" : "c-37";
    case "f":
    case "i":
    case "j":
      return "c-37";
    case "q":
    case "r":
      // The first excluded cohort: a (q) whose parent is also a (q) exists only
      // because C-3 removed the limit, and is exactly what IRCC has paused.
      return parent?.paragraph === paragraph ? "c-3" : "c-24";
    default:
      return "c-24";
  }
}

// ---------------------------------------------------------------------------
// Headline
// ---------------------------------------------------------------------------

/**
 * The line as entered has no anchor: nobody in it was born in Canada or in
 * Newfoundland before the union, and nobody naturalised there.
 *
 * Paragraphs (a), (d), (k) and (l), the ones that do not depend on a citizen
 * parent, all require birth or naturalisation in one of those places, and (m)
 * and (n) require having been there on the pivot date. So a chain of people all born
 * abroad has nothing to reason from, and reporting that as "not a citizen" is
 * wrong twice over: it answers a question nobody asked, and it does so in the
 * one direction that makes someone stop looking.
 *
 * The engine cannot know whether the user has more ancestors to add. It can know
 * that it has not been given an anchor, which is what this says.
 */
function lacksAnchor(people: Person[], statuses: Status[]): boolean {
  // An unresolved or halted chain is already saying something truer than this.
  if (!statuses.every((s) => s.outcome === "fails")) return false;
  return people.every(
    (person) =>
      resolvePlace(person.birthRegion, person.birthDate) === "abroad" &&
      person.facts?.naturalizedInCanada !== true,
  );
}

/**
 * Confidence tracks the applicant's own uncertainty flags and nothing else.
 *
 * It used to count advisories too, back when an advisory meant "IRCC has set
 * files like this aside". They no longer say that: an advisory now reports the
 * guidance a chain is read under, which is as often the reason to be confident
 * as the reason not to be. Counting one would put "read the flags before
 * relying on this" on top of an answer whose flags say it is sound.
 */
function headlineFor(applicant: Status, noAnchor: boolean): Headline {
  const flagged = applicant.flags.length > 0;
  const base = {
    paragraph: applicant.paragraph,
    effectiveDate: applicant.effectiveDate,
  };

  if (noAnchor) {
    return {
      ...base,
      verdict: "incomplete",
      confidence: "unknown",
      summary:
        "No one in this line was born in Canada, or in Newfoundland and Labrador before it joined Confederation, so there is no ancestor to reason from yet. Add the earliest ancestor you know of and this will start to resolve. Every route to citizenship by descent begins with someone who was there.",
    };
  }

  switch (applicant.outcome) {
    case "qualifies":
      return {
        ...base,
        verdict: "qualifies",
        confidence: flagged ? "flagged" : "clear",
        summary: applicant.paragraph
          ? `On the facts given, ${applicant.label} is a citizen under paragraph 3(1)(${applicant.paragraph}), effective ${applicant.effectiveDate}.${
              flagged
                ? " Read the flags below before relying on it: parts of this rest on a reading IRCC has not confirmed."
                : ""
            }`
          : `On the facts given, ${applicant.label} was already a citizen under the Canadian Citizenship Act then in force, effective ${applicant.effectiveDate}.`,
      };
    case "fails":
      return {
        ...base,
        verdict: "fails",
        confidence: flagged ? "flagged" : "clear",
        summary: `On the facts given, no paragraph of section 3(1) describes ${applicant.label}. That is a conclusion about this line as entered, not about every possible route, a second parent, or a different anchor, may reach a different answer.`,
      };
    case "undetermined":
      return {
        ...base,
        verdict: "undetermined",
        confidence: "unknown",
        summary: `${applicant.label} cannot be classified yet. ${
          applicant.missing.length > 0
            ? `${applicant.missing.length} fact${applicant.missing.length === 1 ? "" : "s"} still to establish for this generation`
            : "An earlier generation is unresolved"
        }, and until then any answer here would be invented rather than derived.`,
      };
    case "stopped":
      return {
        ...base,
        verdict: "stopped",
        confidence: "unknown",
        summary:
          applicant.stopReason?.detail ??
          `This tool stops short of classifying ${applicant.label}.`,
      };
    case "incomplete":
      // Chain-level only, and handled by the early return above. No person is
      // ever given this outcome, so reaching here means that invariant broke.
      throw new Error(
        "'incomplete' is a chain-level verdict and must not be set on a person.",
      );
  }
}

// ---------------------------------------------------------------------------
// Which assumptions actually carry the answer
// ---------------------------------------------------------------------------

/**
 * Stamps `decisive` on every assumption by re-running the chain with that
 * default inverted and seeing whether the applicant's answer moves.
 *
 * A five-generation chain reads around forty defaults, so this is forty extra
 * runs. The engine is pure and a run is a fraction of a millisecond, so the cost
 * is nothing next to what it buys: the difference between "here are forty things
 * we assumed" and "three of these would change your answer if we have them
 * wrong, and here they are".
 *
 * Decisiveness is measured against the *applicant*, because that is the answer
 * being reported. A flip that changes a paragraph half way up the line without
 * moving the applicant's own is real but not what the reader is deciding on.
 */
function markDecisiveAssumptions(
  people: Person[],
  result: ChainResult,
  applicantIndex: number,
): void {
  const baseline = result.applicant;

  for (const status of result.statuses) {
    for (const assumption of status.assumptions) {
      if (assumption.factId === null) continue; // aliveness; no single inverse
      const inverted = invertFact(people, assumption.personId, assumption.factId);
      if (inverted === null) continue;
      const alternative = runChain(inverted, applicantIndex).applicant;
      assumption.decisive =
        alternative.outcome !== baseline.outcome ||
        alternative.paragraph !== baseline.paragraph ||
        alternative.effectiveDate !== baseline.effectiveDate;
    }
  }
}

/**
 * A copy of the chain with one boolean fact set to the opposite of the default
 * that was applied. Returns null for anything not a boolean, a numeric fact has
 * no inverse, and in any case only facts with defaults become assumptions.
 */
function invertFact(
  people: Person[],
  personId: string,
  factId: FactId,
): Person[] | null {
  const fallback = FACTS[factId].defaultWhenUnasked;
  if (typeof fallback !== "boolean") return null;

  return people.map((person) =>
    person.id === personId
      ? { ...person, facts: { ...person.facts, [factId]: !fallback } }
      : person,
  );
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function dedupe<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    const k = key(item);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(item);
  }
  return out;
}
