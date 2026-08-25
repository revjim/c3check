import { describe, expect, it } from "vitest";
import { carriedPastDeath, classifyChain } from "@/lib/c3/classify";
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
import type { Paragraph, Person } from "@/lib/c3/types";

const paragraphs = (people: Person[]): (Paragraph | null)[] =>
  classifyChain(people).statuses.map((s) => s.paragraph);

const outcomes = (people: Person[]): string[] =>
  classifyChain(people).statuses.map((s) => s.outcome);

describe("the published GCMS chain", () => {
  // The only end-to-end check against a known-correct IRCC classification that
  // exists. If this breaks, the engine is wrong, not the test.
  it("reproduces k -> o -> q -> q -> g", () => {
    expect(paragraphs(gcmsChain)).toEqual(["k", "o", "q", "q", "g"]);
  });

  it("classifies every generation, not just the applicant", () => {
    expect(outcomes(gcmsChain)).toEqual(Array(5).fill("qualifies"));
  });

  it("puts the anchor and the two (q)s at 1 January 1947, and the (g) at birth", () => {
    const dates = classifyChain(gcmsChain).statuses.map((s) => s.effectiveDate);
    expect(dates).toEqual([
      "1947-01-01",
      "1947-01-01",
      "1947-01-01",
      "1947-01-01",
      "1970-08-08",
    ]);
  });

  it("cites the right deeming provision for each generation", () => {
    const deeming = classifyChain(gcmsChain).statuses.map(
      (s) => s.deemingProvision,
    );
    expect(deeming).toEqual([
      "3(7)(j)",
      "3(7)(k)",
      "3(7)(k)",
      "3(7)(k)",
      "3(7)(e)",
    ]);
  });

  it("prefers (o) over (q) for the first generation abroad, and says why", () => {
    const g1 = classifyChain(gcmsChain).statuses[1];
    expect(g1.paragraph).toBe("o");
    expect(g1.alternatives).toContain("q");
    const tieBreak = g1.trace.find((t) => t.provision === "tie-break");
    expect(tieBreak?.because).toMatch(/k -> o -> q -> q/);
  });

  it("does not make the 1942-style birth a (g): the parent was not yet a citizen", () => {
    const g3 = classifyChain(gcmsChain).statuses[3];
    expect(g3.paragraph).toBe("q");
    const notG = g3.trace.find(
      (t) => t.provision === "3(1)(g)" && t.kind === "not-matched",
    );
    expect(notG?.because).toMatch(/deemed a citizen as of 1 January 1947/);
  });

  it("routes the applicant to the ORG ID IRCC would use", () => {
    const result = classifyChain(gcmsChain);
    expect(result.applicant.orgId?.id).toBe("O181367939516");
    expect(result.statuses[2].orgId?.id).toBe("O181369686362");
  });

  it("carries the (o) claim past a parent who died before the deeming date", () => {
    const g1 = classifyChain(gcmsChain).statuses[1];
    expect(g1.trace.some((t) => t.provision === "3(1.2)")).toBe(true);
  });

  it("leads with a clear headline: nothing about this chain is now in doubt", () => {
    // It was "flagged" while the second-generation (q) and the q -> q pair were
    // open questions. The guidance at ATIP pp. 134 to 136 answered both, and an
    // answer that reproduces a real IRCC classification exactly should not tell
    // the reader to be wary of it. What it rests on is still listed, separately.
    const { headline } = classifyChain(gcmsChain);
    expect(headline.verdict).toBe("qualifies");
    expect(headline.paragraph).toBe("g");
    expect(headline.confidence).toBe("clear");
    expect(headline.summary).toMatch(/3\(1\)\(g\)/);
    expect(headline.summary).not.toMatch(/Read the flags/);
  });
});

describe("the female-anchor variant", () => {
  it("produces the same cascade from a different losing event", () => {
    expect(paragraphs(femaleAnchorChain)).toEqual(["k", "o", "q", "q", "g"]);
  });
});

describe("a modern anchor", () => {
  it("makes someone born in Canada in 1960 a (d), not a (k)", () => {
    const [g0] = classifyChain(modernAnchorChain).statuses;
    expect(g0.paragraph).toBe("d");
    expect(g0.effectiveDate).toBe("1960-05-04");
    expect(g0.alternatives).toEqual([]);
  });

  it("makes the child born abroad in 1990 a (b) from birth", () => {
    const g1 = classifyChain(modernAnchorChain).statuses[1];
    expect(g1.paragraph).toBe("b");
    expect(g1.effectiveDate).toBe("1990-01-20");
    expect(g1.deemingProvision).toBe("3(7)(h)");
  });

  it("does not attach an ORG ID in the first generation abroad", () => {
    expect(classifyChain(modernAnchorChain).statuses[1].orgId).toBeNull();
  });
});

describe("born in Canada under the current Act", () => {
  const chain: Person[] = [
    { id: "g0", label: "G0", birthDate: "1985-06-01", birthRegion: "canada" },
  ];

  it("is an (a), effective from birth and citing no deeming provision", () => {
    const [g0] = classifyChain(chain).statuses;
    expect(g0.paragraph).toBe("a");
    expect(g0.effectiveDate).toBe("1985-06-01");
    // 3(7) has no rule for (a), the paragraph operates at the moment of birth.
    expect(g0.deemingProvision).toBeNull();
  });

  it("gives way to subsection 3(2) for the child of a foreign diplomat", () => {
    const diplomat = withFacts(chain, "g0", { foreignDiplomatParent: true });
    const [g0] = classifyChain(diplomat).statuses;
    expect(g0.outcome).toBe("fails");
    expect(
      g0.trace.some((t) => t.provision === "3(1)(a)" && t.because.includes("3(2)")),
    ).toBe(true);
  });

  it("cites no deeming provision for a (d) either", () => {
    // The map records 3(7)(b) against (d), but that subparagraph reaches only a
    // (d) who lost citizenship by grant and resumed it.
    const [g0] = classifyChain(modernAnchorChain).statuses;
    expect(g0.paragraph).toBe("d");
    expect(g0.deemingProvision).toBeNull();
  });
});

describe("a citizen the current Act does not describe", () => {
  // Someone born in Canada before 1947 who kept British subject status became a
  // citizen on 1 January 1947 under the 1946 Act. If they died before 1977 they
  // are not a (d), and no other paragraph reaches them, but they were a
  // citizen, and paragraph (q) names exactly this person as a parent.
  const chain: Person[] = [
    {
      id: "g0",
      label: "G0",
      birthDate: "1900-04-04",
      birthRegion: "canada",
      deathDate: "1960-02-02",
      facts: { ceasedBritishSubject: false },
    },
    { id: "g1", label: "G1", birthDate: "1930-05-05", birthRegion: "outside" },
  ];

  it("records them as a citizen with no paragraph", () => {
    const [g0] = classifyChain(chain).statuses;
    expect(g0.outcome).toBe("qualifies");
    expect(g0.paragraph).toBeNull();
    expect(g0.effectiveDate).toBe("1947-01-01");
    expect(g0.became1947ActCitizen).toBe(true);
  });

  it("makes their child abroad a (q) where section 4(b) did not reach them", () => {
    // (q) is the paragraph for someone the 1946 Act itself missed, and its last
    // limb says so: "and the person did not become a citizen on that day".
    // Having become an alien by 1947 is what puts this child outside s. 4(b).
    const g1 = classifyChain(withFacts(chain, "g1", { ceasedBritishSubject: true }))
      .statuses[1];
    expect(g1.paragraph).toBe("q");
    const matched = g1.trace.find(
      (t) => t.provision === "3(1)(q)" && t.kind === "matched",
    );
    expect(matched?.because).toMatch(
      /a parent who became a citizen on 1947-01-01 under the Canadian Citizenship Act/,
    );
  });

  it("makes that same child a (d) where section 4(b) did reach them", () => {
    // Born abroad in 1930 to a father born in Canada who was never an alien, and
    // a minor on 1 January 1947: s. 4(b) of the 1946 Act made them a natural-born
    // citizen that day. Having become a citizen on that day is exactly what (q)
    // excludes, so the paragraph is (d) and the date is still 1947.
    const g1 = classifyChain(withFacts(chain, "g1", { ceasedBritishSubject: false }))
      .statuses[1];
    expect(g1.paragraph).toBe("d");
    expect(g1.effectiveDate).toBe("1947-01-01");
    expect(g1.became1947ActCitizen).toBe(true);
    const matched = g1.trace.find(
      (t) => t.provision === "3(1)(d)" && t.kind === "matched",
    );
    expect(matched?.because).toMatch(/section 4\(b\) of the Canadian Citizenship Act/);
    // The section runs through the father on its own words, and this engine
    // follows a line rather than a family. Say so rather than bury it.
    expect(g1.flags.map((f) => f.id)).toContain("parent-line");
  });

  it("asks whether the child was an alien rather than guessing (d) or (q)", () => {
    const g1 = classifyChain(chain).statuses[1];
    expect(g1.outcome).toBe("undetermined");
    expect(g1.missing.map((m) => m.factId)).toContain("ceasedBritishSubject");
  });

  it("keeps the same person a (d) if they lived past 1977", () => {
    const lived = chain.map((p) =>
      p.id === "g0" ? { ...p, deathDate: undefined } : p,
    );
    expect(paragraphs(withFacts(lived, "g1", { ceasedBritishSubject: true }))).toEqual([
      "d",
      "q",
    ]);
  });
});

describe("section 4(b) against section 5(b) of the 1946 Act", () => {
  // Registration is s. 5(b)(ii), and s. 5 reaches only a birth after the Act
  // came into force. A birth abroad before 1947 ran through s. 4(b), which has
  // no registration limb, so answering "yes, it was registered" must not make a
  // 1947 citizen of someone the former Act never reached.
  const preUnion: Person[] = [
    {
      id: "g0",
      label: "G0",
      birthDate: "1890-01-01",
      birthRegion: "canada",
      facts: { ceasedBritishSubject: true },
    },
    {
      id: "g1",
      label: "G1",
      birthDate: "1920-01-01",
      birthRegion: "outside",
      facts: { birthAbroadRegistered: true, ceasedBritishSubject: true },
    },
  ];

  it("does not let a registration answer confer citizenship on a pre-1947 birth", () => {
    const g1 = classifyChain(preUnion).statuses[1];
    expect(g1.became1947ActCitizen).toBe(false);
    // A (k) anchor, so the child is an (o): the paragraph the Act wrote for them.
    expect(g1.paragraph).toBe("o");
  });

  it("still confers it from birth on a post-1947 birth", () => {
    const post = preUnion.map((p) =>
      p.id === "g1" ? { ...p, birthDate: "1950-01-01" as const } : p,
    );
    const g1 = classifyChain(post).statuses[1];
    expect(g1.paragraph).toBe("d");
    expect(g1.effectiveDate).toBe("1950-01-01");
    const matched = g1.trace.find(
      (t) => t.provision === "3(1)(d)" && t.kind === "matched",
    );
    expect(matched?.because).toMatch(/section 5\(b\)\(ii\)/);
  });

  it("does not reach an adult abroad who was never landed in Canada", () => {
    // The commonest (q) shape, and the one s. 4(b) misses on its closing words:
    // 27 on 1 January 1947 and never admitted for permanent residence.
    const adult: Person[] = [
      {
        id: "g0",
        label: "G0",
        birthDate: "1895-01-01",
        birthRegion: "canada",
        facts: { ceasedBritishSubject: false },
      },
      {
        id: "g1",
        label: "G1",
        birthDate: "1919-06-01",
        birthRegion: "outside",
        facts: { ceasedBritishSubject: false },
      },
    ];
    expect(paragraphs(adult)).toEqual(["d", "q"]);
  });

  it("reaches that same adult once they were landed for permanent residence", () => {
    const landed: Person[] = [
      {
        id: "g0",
        label: "G0",
        birthDate: "1895-01-01",
        birthRegion: "canada",
        facts: { ceasedBritishSubject: false },
      },
      {
        id: "g1",
        label: "G1",
        birthDate: "1919-06-01",
        birthRegion: "outside",
        facts: { ceasedBritishSubject: false, admittedForPRBefore1947: true },
      },
    ];
    expect(paragraphs(landed)).toEqual(["d", "d"]);
  });
});

describe("3(6.3)", () => {
  it("resolves an (m)-and-(o) overlap to (o)", () => {
    const g1 = classifyChain(overlapChain).statuses[1];
    expect(g1.paragraph).toBe("o");
    const superseded = g1.trace.find((t) => t.provision === "3(6.3)");
    expect(superseded?.kind).toBe("superseded");
    expect(superseded?.because).toMatch(/\(m\)/);
  });

  it("keeps (m) visible as an alternative rather than silently dropping it", () => {
    const g1 = classifyChain(overlapChain).statuses[1];
    expect(g1.trace.some((t) => t.provision === "3(1)(m)" && t.kind === "matched")).toBe(
      true,
    );
  });

  it("flags the (m) judgment call even though (m) lost", () => {
    const g1 = classifyChain(overlapChain).statuses[1];
    expect(g1.flags.map((f) => f.id)).toContain("judgment-call");
  });
});

describe("Newfoundland", () => {
  it("routes a pre-union birth to the (l)/(p) track, not (k)/(o)", () => {
    const statuses = classifyChain(newfoundlandBeforeUnionChain).statuses;
    expect(statuses.map((s) => s.paragraph)).toEqual(["l", "p"]);
    expect(statuses.map((s) => s.effectiveDate)).toEqual([
      "1949-04-01",
      "1949-04-01",
    ]);
    expect(statuses.map((s) => s.deemingProvision)).toEqual([
      "3(7)(l)",
      "3(7)(m)",
    ]);
  });

  it("prefers (p) over (r), mirroring the (o)-over-(q) decision", () => {
    const g1 = classifyChain(newfoundlandBeforeUnionChain).statuses[1];
    expect(g1.paragraph).toBe("p");
    expect(g1.alternatives).toContain("r");
  });

  it("keeps the (m) and (n) tracks apart, though one fact names them both", () => {
    const person: Person[] = [
      {
        id: "g0",
        label: "G0",
        birthDate: "1910-01-01",
        birthRegion: "outside",
        deathDate: "1990-01-01",
        facts: {
          livedInCanadaOrNewfoundland: true,
          britishSubjectOnPivot: true,
          ordinarilyResidentOnPivot: true,
          canadianDomicileOnPivot: false,
          residentInNewfoundland: true,
        },
      },
    ];
    const [g0] = classifyChain(person).statuses;
    expect(g0.paragraph).toBe("n");
    expect(g0.effectiveDate).toBe("1949-04-01");
    expect(g0.alternatives).toEqual([]);
  });

  it("raises the excluded-cohort flag for consecutive (r)s as well as (q)s", () => {
    const chain: Person[] = [
      {
        id: "g0",
        label: "G0",
        birthDate: "1920-01-01",
        birthRegion: "newfoundland",
        facts: {
          ceasedBritishSubject: false,
          // Asked because a Newfoundlander living in Canada on 1 January 1947
          // is an (m) in their own right, which would outrank the (d).
          britishSubjectOnPivot: true,
          ordinarilyResidentOnPivot: false,
        },
      },
      { id: "g1", label: "G1", birthDate: "1935-01-01", birthRegion: "outside" },
      { id: "g2", label: "G2", birthDate: "1945-01-01", birthRegion: "outside" },
    ];
    const statuses = classifyChain(chain).statuses;
    expect(statuses.map((s) => s.paragraph)).toEqual(["d", "r", "r"]);
  });

  it("treats a post-union Newfoundland birth as a birth in Canada", () => {
    const statuses = classifyChain(newfoundlandAfterUnionChain).statuses;
    expect(statuses[0].paragraph).toBe("d");
    expect(statuses[1].paragraph).toBe("b");
  });
});

describe("undetermined", () => {
  it("names the fact and the documents rather than guessing", () => {
    const result = classifyChain(unaskedAnchorChain);
    const [g0] = result.statuses;

    expect(g0.outcome).toBe("undetermined");
    expect(g0.paragraph).toBeNull();

    const gap = g0.missing.find((m) => m.factId === "ceasedBritishSubject");
    expect(gap).toBeDefined();
    expect(gap?.question).toMatch(/G0/);
    expect(gap?.documents.join(" ")).toMatch(/naturalisation certificate/i);
  });

  it("propagates down the line instead of denying the descendant", () => {
    const result = classifyChain(unaskedAnchorChain);
    expect(result.statuses[1].outcome).toBe("undetermined");
    expect(result.headline.verdict).toBe("undetermined");
    expect(result.headline.confidence).toBe("unknown");
  });

  it("resolves once the fact is supplied", () => {
    const answered = withFacts(unaskedAnchorChain, "g0", {
      ceasedBritishSubject: true,
    });
    expect(paragraphs(answered)).toEqual(["k", "o"]);
  });

  it("does not report a fact that could not have changed the answer", () => {
    // G1 did live in Canada, so the (m) branch opens and nobody has been asked
    // whether they were a British subject there in 1947. It stays open, but
    // 3(6.3) would supersede (m) either way, so it is a footnote, not a gap.
    const chain = withFacts(gcmsChain, "g1", {
      livedInCanadaOrNewfoundland: true,
    });
    const g1 = classifyChain(chain).statuses[1];
    expect(g1.paragraph).toBe("o");
    expect(g1.trace.some((t) => t.provision === "3(1)(m)" && t.kind === "unknown")).toBe(
      true,
    );
    expect(g1.outcome).toBe("qualifies");
    expect(g1.missing).toEqual([]);
    expect(
      g1.trace.some((t) => t.kind === "note" && t.because.includes("could not have changed")),
    ).toBe(true);
  });
});

describe("assumptions", () => {
  it("applies a default and reports it, never silently", () => {
    const result = classifyChain(gcmsChain);
    const alienage = result.assumptions.find(
      (a) => a.factId === "declarationOfAlienage" && a.personId === "g0",
    );
    expect(alienage).toBeDefined();
    expect(alienage?.statement).toMatch(/assumed not to have made a declaration/);
    expect(alienage?.documents.length).toBeGreaterThan(0);
  });

  it("says when it assumed someone was still alive", () => {
    const result = classifyChain(modernAnchorChain);
    const alive = result.assumptions.find(
      (a) => a.factId === null && a.personId === "g0",
    );
    expect(alive?.statement).toMatch(/no date of death/);
  });

  it("lets an assumption be overridden, and the answer changes", () => {
    const overridden = withFacts(gcmsChain, "g0", {
      declarationOfAlienage: true,
    });
    expect(outcomes(overridden)[0]).toBe("fails");
  });
});

describe("detect and stop", () => {
  it("stops at an adoption and points at section 5.1", () => {
    const adopted = withFacts(gcmsChain, "g2", { adopted: true });
    const result = classifyChain(adopted);

    expect(result.statuses[2].outcome).toBe("stopped");
    expect(result.statuses[2].stopReason?.id).toBe("adoption");
    expect(result.statuses[2].stopReason?.provision).toMatch(/5\.1/);
  });

  it("stops everything below the adoption too", () => {
    const result = classifyChain(withFacts(gcmsChain, "g2", { adopted: true }));
    expect(result.statuses.map((s) => s.outcome)).toEqual([
      "qualifies",
      "qualifies",
      "stopped",
      "stopped",
      "stopped",
    ]);
    expect(result.statuses[3].stopReason?.id).toBe("ancestor-stopped");
  });

  // Reported on r/CanadianbyDescent: an adopted anchor born in Canada was
  // reported as a dead end for the whole line. Adoption only matters where the
  // claim runs through a parent, and a birth in Canada reaches no paragraph
  // that looks at one.
  it("does not stop for an anchor born in Canada who was adopted", () => {
    const result = classifyChain(withFacts(gcmsChain, "g0", { adopted: true }));

    expect(result.statuses.map((s) => s.paragraph)).toEqual([
      "k",
      "o",
      "q",
      "q",
      "g",
    ]);
    expect(result.statuses.map((s) => s.outcome)).toEqual(
      Array(5).fill("qualifies"),
    );
  });

  it("does not stop for a pre-union Newfoundland birth either", () => {
    const result = classifyChain(
      withFacts(newfoundlandBeforeUnionChain, "g0", { adopted: true }),
    );
    expect(result.statuses.map((s) => s.paragraph)).toEqual(["l", "p"]);
  });

  it("never puts the adoption question about a birth it cannot matter for", () => {
    // Not merely non-decisive: unread, so the interview has nothing to confirm.
    const adopted = (personId: string) => (a: { personId: string; factId: string | null }) =>
      a.personId === personId && a.factId === "adopted";
    const result = classifyChain(gcmsChain);

    expect(result.assumptions.find(adopted("g0"))).toBeUndefined();
    expect(result.assumptions.find(adopted("g1"))).toBeDefined();
  });

  it("still stops at an adoption below a Canadian-born adoptee", () => {
    const result = classifyChain(
      withFacts(withFacts(gcmsChain, "g0", { adopted: true }), "g2", {
        adopted: true,
      }),
    );
    expect(result.statuses.map((s) => s.outcome)).toEqual([
      "qualifies",
      "qualifies",
      "stopped",
      "stopped",
      "stopped",
    ]);
    expect(result.statuses[2].stopReason?.id).toBe("adoption");
  });

  it("stops at a loss-and-restoration event and names the paragraphs", () => {
    const result = classifyChain(
      withFacts(gcmsChain, "g3", { lostAndRestored: true }),
    );
    const g3 = result.statuses[3];
    expect(g3.outcome).toBe("stopped");
    expect(g3.stopReason?.id).toBe("loss-and-restoration");
    expect(g3.stopReason?.provision).toBe("3(1)(f), (h), (i), (j)");
  });

  it("stops for someone who already holds citizenship by grant", () => {
    const result = classifyChain(
      withFacts(gcmsChain, "g4", { citizenshipByGrant: true }),
    );
    expect(result.applicant.stopReason?.id).toBe("citizen-by-grant");
    expect(result.headline.verdict).toBe("stopped");
  });

  it("does not stop for a grant that was renounced, the bars deal with that", () => {
    const result = classifyChain(
      withFacts(gcmsChain, "g4", {
        citizenshipByGrant: true,
        renouncedCitizenship: true,
      }),
    );
    expect(result.applicant.outcome).not.toBe("stopped");
  });
});

describe("the advisory layer", () => {
  it("says IRCC's guidance covers a (q) whose parent is also a (q)", () => {
    const result = classifyChain(gcmsChain);
    const advisory = result.advisories.find((a) => a.id === "derived-paragraph");
    expect(advisory?.title).toMatch(/\(q\) whose parent is also a \(q\)/);
    expect(advisory?.detail).toMatch(/deemed to be citizens as of January 1, 1947/);
  });

  it("says a death in the line does not break the claim, and what to evidence", () => {
    const result = classifyChain(gcmsChain);
    const advisory = result.advisories.find((a) => a.id === "deceased-ancestor");
    expect(advisory?.detail).toMatch(/2009, 2015 or 2025 amendments/);
    expect(advisory?.action).toMatch(/evidence/i);
  });

  it("says what IRCC accepted as proof of the anchor's birth, and from whom", () => {
    const result = classifyChain(gcmsChain);
    const advisory = result.advisories.find(
      (a) => a.id === "documentary-standard",
    );
    expect(advisory?.detail).toMatch(/Third Party Source/);
    expect(advisory?.detail).toMatch(/acceptable source authorities/);
    expect(advisory?.personIds).toEqual([result.statuses[0].personId]);
    expect(advisory?.documents?.length).toBeGreaterThan(0);
  });

  it("raises the documentary advisory only where the anchor predates the pivot", () => {
    // A birth in Canada in 1960 is on a certificate the province will issue on
    // request. The letter is about the births that are not.
    const modern = classifyChain(modernAnchorChain);
    expect(modern.statuses[0].paragraph).toBe("d");
    expect(modern.advisories.some((a) => a.id === "documentary-standard")).toBe(
      false,
    );
  });

  it("raises no advisory that tells anyone their file is on hold", () => {
    for (const chain of [gcmsChain, femaleAnchorChain, overlapChain]) {
      for (const advisory of classifyChain(chain).advisories) {
        expect(`${advisory.title} ${advisory.detail} ${advisory.action ?? ""}`).not.toMatch(
          /set aside|on hold|not finalis|paused/i,
        );
      }
    }
  });

  it("names an ancestor who died before the amendment that remedied them", () => {
    const result = classifyChain(gcmsChain);
    const g0 = result.statuses[0];
    expect(g0.remediedBy).toBe("c-24");
    const advisory = result.advisories.find((a) => a.id === "deceased-ancestor");
    expect(advisory?.personIds).toContain(g0.personId);
  });

  it("names every deceased generation the claim runs through, however many", () => {
    // Subsection 3(1.5) reaches "their parent or both their parent and their
    // parent's parent" and no further, which once looked like a ceiling. The
    // guidance says "parent, grandparent, or ancestor", so there is none.
    const threeDead = gcmsChain.map((p) =>
      p.id === "g2"
        ? { ...p, deathDate: "1999-01-01" }
        : p.id === "g3"
          ? { ...p, deathDate: "2005-01-01" }
          : p,
    );
    const advisory = classifyChain(threeDead).advisories.find(
      (a) => a.id === "deceased-ancestor",
    );
    expect(advisory?.personIds.length).toBeGreaterThan(2);
  });

  it("leaves a second-generation (q) unflagged, and explains it at chain level", () => {
    const result = classifyChain(gcmsChain);
    expect(result.statuses[2].paragraph).toBe("q");
    expect(result.statuses[2].generationAbroad).toBe(2);
    expect(result.statuses[2].flags).toEqual([]);
    expect(result.advisories.some((a) => a.id === "derived-paragraph")).toBe(true);
  });
});

describe("a line that has not reached Canada yet", () => {
  // The state an interview that walks backwards from the applicant passes
  // through on every screen but the last. It must not read as a refusal.
  const noAnchor: Person[] = [
    { id: "mother", label: "My mother", birthDate: "1955-01-01", birthRegion: "outside" },
    { id: "me", label: "Me", birthDate: "1980-01-01", birthRegion: "outside" },
  ];

  it("reports incomplete, not fails", () => {
    const { headline } = classifyChain(noAnchor);
    expect(headline.verdict).toBe("incomplete");
    expect(headline.confidence).toBe("unknown");
    expect(headline.summary).toMatch(/no ancestor to reason from yet/);
    expect(headline.summary).toMatch(/Add the earliest ancestor you know of/);
  });

  it("becomes a real answer as soon as an anchor is added", () => {
    const withAnchor: Person[] = [
      {
        id: "grandmother",
        label: "My grandmother",
        birthDate: "1930-01-01",
        birthRegion: "canada",
        // Born in Canada before 1947, so the engine still needs to know she
        // kept British subject status, otherwise she is undetermined, not a (d).
        facts: { ceasedBritishSubject: false },
      },
      ...noAnchor,
    ];
    const result = classifyChain(withAnchor);
    expect(result.headline.verdict).toBe("qualifies");
    expect(result.statuses.map((s) => s.paragraph)).toEqual(["d", "g", "b"]);
  });

  it("does not claim incompleteness where an anchor exists and simply failed", () => {
    // Born in Canada before 1947, ceased to be a British subject, so a (k) but
    // for the declaration of alienage that bars it. There is an anchor; it just
    // leads nowhere. Death is deliberately not the dead end here: subsection
    // 3(1.3) carries a claim past one, which is what the tests below check.
    const deadEnd: Person[] = [
      {
        id: "g0",
        birthDate: "1880-01-01",
        birthRegion: "canada",
        facts: { ceasedBritishSubject: true, declarationOfAlienage: true },
      },
      { id: "g1", birthDate: "1910-01-01", birthRegion: "outside" },
    ];
    expect(classifyChain(deadEnd).headline.verdict).toBe("fails");
  });

  it("does not claim incompleteness for a chain that is merely undetermined", () => {
    expect(classifyChain(unaskedAnchorChain).headline.verdict).toBe("undetermined");
  });
});

describe("which assumptions actually carry the answer", () => {
  it("marks a default that changes the answer as decisive", () => {
    const result = classifyChain(gcmsChain);
    // Flipping the anchor's declaration of alienage takes the whole line down.
    const alienage = result.assumptions.find(
      (a) => a.personId === "g0" && a.factId === "declarationOfAlienage",
    );
    expect(alienage?.decisive).toBe(true);
  });

  it("marks a default that carried nothing as not decisive", () => {
    const result = classifyChain(gcmsChain);
    // G0 was born in Canada, so whether they also naturalised there is moot.
    const naturalised = result.assumptions.find(
      (a) => a.personId === "g0" && a.factId === "naturalizedInCanada",
    );
    expect(naturalised?.decisive).toBe(false);
  });

  it("leaves most of the forty alone, so the few that matter can be seen", () => {
    const { assumptions } = classifyChain(gcmsChain);
    const decisive = assumptions.filter((a) => a.decisive === true);
    expect(assumptions.length).toBeGreaterThan(20);
    expect(decisive.length).toBeGreaterThan(0);
    expect(decisive.length).toBeLessThan(assumptions.length / 2);
  });

  it("does not assess the aliveness assumption, and says so rather than guessing", () => {
    const alive = classifyChain(gcmsChain).assumptions.find(
      (a) => a.factId === null,
    );
    expect(alive).toBeDefined();
    expect(alive?.decisive).toBeUndefined();
  });

  it("can be switched off, and then reports nothing either way", () => {
    const result = classifyChain(gcmsChain, { assessAssumptions: false });
    expect(result.assumptions.every((a) => a.decisive === undefined)).toBe(true);
  });

  it("agrees with reality: flipping a decisive default really does move the answer", () => {
    // Guards against the counterfactual pass drifting away from the engine.
    const result = classifyChain(gcmsChain);
    for (const a of result.assumptions.filter((x) => x.decisive === true)) {
      if (a.factId === null) continue;
      const flipped = withFacts(gcmsChain, a.personId, { [a.factId]: true });
      const alt = classifyChain(flipped, { assessAssumptions: false });
      expect(
        alt.applicant.paragraph !== result.applicant.paragraph ||
          alt.applicant.outcome !== result.applicant.outcome,
        `${a.personId}:${a.factId} was marked decisive but changed nothing`,
      ).toBe(true);
    }
  });
});

describe("a chain that carries on past the applicant", () => {
  /**
   * A child born abroad after Bill C-3 came into force, to a
   * first-generation-abroad parent. This is the one situation where subsection
   * 3(3) still bites, and it can only arise for a descendant: the substantial
   * connection test is a question about the *parent's* days in Canada that only
   * a child makes relevant.
   */
  const withChild = postCifChain({ presenceDaysInCanada: 1095 });

  it("classifies a child of the applicant on their own facts", () => {
    const result = classifyChain(withChild, { applicantIndex: 1 });
    expect(result.statuses.map((s) => s.paragraph)).toEqual(["d", "b", "b"]);
    expect(result.statuses[2].generationAbroad).toBe(2);
  });

  it("keeps the answer about the applicant, not the youngest person", () => {
    const result = classifyChain(withChild, { applicantIndex: 1 });
    expect(result.applicantIndex).toBe(1);
    expect(result.applicant.personId).toBe("g1");
    expect(result.headline.summary).toContain("G1");
    // And with no index given, the last person is the applicant, which is what
    // every existing caller and fixture relies on.
    expect(classifyChain(withChild).applicant.personId).toBe("g2");
  });

  it("says the child is not a citizen where the presence test is not met", () => {
    const short = classifyChain(postCifChain({ presenceDaysInCanada: 40 }), {
      applicantIndex: 1,
    });
    expect(short.statuses[1].outcome).toBe("qualifies");
    expect(short.statuses[2].outcome).toBe("fails");
    // The applicant's own answer is untouched by their child's.
    expect(short.applicant.paragraph).toBe("b");
  });

  it("measures decisiveness against the applicant, through every re-run", () => {
    // The trap: `markDecisiveAssumptions` re-runs the whole chain once per
    // inverted default, so the index has to live inside the re-run. Threading it
    // only into the outer result would compare the real applicant against the
    // youngest descendant on all forty re-runs, and mis-stamp `decisive` on
    // every assumption in the line. Adoption of the child halts the child and
    // nobody else, so it carries the last person's answer and not G1's.
    const adoptedChild = (a: { personId: string; factId: string | null }) =>
      a.personId === "g2" && a.factId === "adopted";

    const asChild = classifyChain(withChild);
    expect(asChild.assumptions.find(adoptedChild)?.decisive).toBe(true);

    const asParent = classifyChain(withChild, { applicantIndex: 1 });
    expect(asParent.assumptions.find(adoptedChild)?.decisive).toBe(false);
  });

  it("clamps an index that is not a position in the chain", () => {
    // A results page is a bad place to find out that the applicant is undefined.
    for (const applicantIndex of [-1, 99, 1.5, Number.NaN]) {
      const result = classifyChain(withChild, { applicantIndex });
      expect(result.statuses[result.applicantIndex], String(applicantIndex)).toBe(
        result.applicant,
      );
    }
  });
});

describe("chain-level aggregation", () => {
  it("collects assumptions and gaps across every generation, deduplicated", () => {
    const result = classifyChain(unaskedAnchorChain);
    const keys = result.missing.map((m) => `${m.personId}:${m.factId}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toContain("g0:ceasedBritishSubject");
  });

  it("rejects an empty chain rather than inventing an applicant", () => {
    expect(() => classifyChain([])).toThrow(/at least one person/);
  });
});

describe("citizen despite death of parent", () => {
  // Reported on r/CanadianbyDescent: the engine stopped a claim dead at a
  // Canadian-born grandparent who died before 1947, on the reasoning that they
  // never became a citizen and that dying is not ceasing to be a British
  // subject. Both halves are right. The conclusion was not: subsections 3(1.2)
  // to 3(1.4) exist for exactly this, and were unreachable in the cases they
  // were written for.
  const diedBefore1947: Person[] = [
    {
      id: "g0",
      label: "G0",
      birthDate: "1890-04-01",
      birthRegion: "canada",
      deathDate: "1945-06-01",
      facts: { ceasedBritishSubject: false },
    },
    { id: "g1", label: "G1", birthDate: "1920-05-05", birthRegion: "outside" },
    { id: "g2", label: "G2", birthDate: "1955-05-05", birthRegion: "outside" },
  ];

  it("carries a (q) past a Canadian parent who died before 1947, by 3(1.3)", () => {
    expect(paragraphs(diedBefore1947)).toEqual([null, "q", "g"]);
    expect(outcomes(diedBefore1947)).toEqual(["fails", "qualifies", "qualifies"]);
  });

  it("cites 3(1.3) in the child's trace rather than reaching the answer silently", () => {
    const g1 = classifyChain(diedBefore1947).statuses[1];
    expect(g1.trace.some((t) => t.provision === "3(1.3)")).toBe(true);
  });

  it("does not make the deceased ancestor a citizen", () => {
    // IRCC's longstanding position, ATIP p. 133: deceased persons cannot be
    // Canadian citizens. The bridges make the descendant one, not the ancestor.
    const g0 = classifyChain(diedBefore1947).statuses[0];
    expect(g0.outcome).toBe("fails");
    expect(g0.effectiveDate).toBeNull();
  });

  it("says on the deceased ancestor's own card that the line carries on", () => {
    // "No paragraph applies", against the person the whole claim anchors on,
    // is true and by itself reads as a refusal. Reported from r/CanadianbyDescent
    // twice over: once as a bug, and once as an argument that the ancestor must
    // therefore be a (d) posthumously. They are not, and 3(1.3) is the proof:
    // it says in terms that such a parent "did not become a citizen on that
    // day", and would have had nothing to fix if they had.
    const g0 = classifyChain(diedBefore1947).statuses[0];
    expect(carriedPastDeath(g0)).toBe(true);
    const note = g0.trace.find((t) => t.provision === "3(1.3)");
    expect(note?.kind).toBe("note");
    expect(note?.because).toMatch(/immediately before 15 February 1977/);
    expect(note?.because).toMatch(/not the end of the line/);
    expect(note?.because).toMatch(/paragraph \(q\)/);
  });

  it("claims no bridge for an ancestor no subsection can carry", () => {
    const barred = diedBefore1947.map((p) =>
      p.id === "g0"
        ? { ...p, facts: { ceasedBritishSubject: true, declarationOfAlienage: true } }
        : p,
    );
    expect(carriedPastDeath(classifyChain(barred).statuses[0])).toBe(false);
    expect(carriedPastDeath(classifyChain(gcmsChain).statuses[0])).toBe(false);
  });

  it("reaches the same answer whether the ancestor died before 1947 or lived", () => {
    const survived = diedBefore1947.map((p) =>
      p.id === "g0" ? { ...p, deathDate: undefined } : p,
    );
    // The living anchor is a (d), which the dead one cannot be. What must match
    // is everything downstream of them.
    expect(paragraphs(survived).slice(1)).toEqual(
      paragraphs(diedBefore1947).slice(1),
    );
  });

  it("does not rescue a line whose anchor ceased to be a British subject and was barred", () => {
    const barred = diedBefore1947.map((p) =>
      p.id === "g0"
        ? { ...p, facts: { ceasedBritishSubject: true, declarationOfAlienage: true } }
        : p,
    );
    expect(outcomes(barred)).toEqual(["fails", "fails", "fails"]);
  });

  it("carries an (r) past a Newfoundland parent who died before the union, by 3(1.4)", () => {
    const nfld: Person[] = [
      {
        id: "g0",
        birthDate: "1890-04-01",
        birthRegion: "newfoundland",
        deathDate: "1945-06-01",
        facts: { ceasedBritishSubject: false },
      },
      { id: "g1", birthDate: "1925-05-05", birthRegion: "outside" },
    ];
    const result = classifyChain(nfld);
    expect(result.statuses[1].paragraph).toBe("r");
    expect(result.statuses[1].trace.some((t) => t.provision === "3(1.4)")).toBe(true);
  });

  it("carries an (o) past a parent who would have been an (m) but for their death, by 3(1.2)", () => {
    // Born abroad, ordinarily resident in Canada on 1 January 1947, except that
    // they died in 1945, and paragraph (m) describes a status *on* that date.
    const wouldBeM: Person[] = [
      {
        id: "g0",
        birthDate: "1900-01-01",
        birthRegion: "outside",
        deathDate: "1945-06-01",
        facts: {
          livedInCanadaOrNewfoundland: true,
          britishSubjectOnPivot: true,
          ordinarilyResidentOnPivot: true,
          canadianDomicileOnPivot: false,
          naturalizedInCanada: false,
        },
      },
      { id: "g1", birthDate: "1930-01-01", birthRegion: "outside" },
    ];
    const result = classifyChain(wouldBeM);
    expect(result.statuses[1].paragraph).toBe("o");
    expect(result.statuses[1].trace.some((t) => t.provision === "3(1.2)")).toBe(true);
  });
});
