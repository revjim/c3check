/**
 * The advisory layer: what IRCC's own instructions say about a chain like this.
 *
 * Two kinds of output. **Uncertainty flags** attach to a person and say that the
 * paragraph assigned rests on a contested reading or a judgment call.
 * **Advisories** attach to the chain and describe how the department handles a
 * file like this one, which is not the same question as what the Act says.
 *
 * Both are reported separately from the classification, never folded into it.
 *
 * Most of it is guidance. One advisory is not: what IRCC accepted as *proof*
 * of an anchor's birth, taken from a procedural fairness letter an applicant
 * published. That is not policy either, but it is the only public account of
 * the evidentiary standard that reopened an approved file, and a chain that is
 * right on the law and wrong on the documents fails just as completely.
 *
 * Everything else here is read from the current guidance in ATIP release
 * 1A-2025-14201, pages 132 to 136, which is the most recent internal material
 * in that release: it describes Bill C-3's coming into force on 15 December
 * 2025 in the past tense, where every other document in it that touches these
 * questions is provably earlier. The Transition Guide is carried by an email
 * timestamped 12 December 2025 (p. 81) saying the bill "will be coming into
 * force"; the officer training deck says at p. 138 that the bill "is expected
 * to come into force on December 15". Where the earlier material and pages 132
 * to 136 disagree, the later guidance is what an officer is working from, and
 * it is what this tool follows.
 */

import { AMEND_2009, AMEND_2015, CIF, isBefore, pivotFor } from "./dates";
import { DOCUMENTS } from "./documents";
import type { Advisory, Amendment, Status } from "./types";

/** The date each amending Act came into force. */
const IN_FORCE: Partial<Record<Amendment, string>> = {
  "c-37": AMEND_2009,
  "c-24": AMEND_2015,
  "c-3": CIF,
};

/** Died before the amendment that put them inside s. 3(1) came into force. */
function diedBeforeTheirRemedy(status: Status): boolean {
  if (status.deathDate === null || status.remediedBy === null) return false;
  const inForce = IN_FORCE[status.remediedBy];
  return inForce !== undefined && isBefore(status.deathDate, inForce);
}

/**
 * Ancestors this claim runs through who died before the law reached them.
 *
 * Two ways to be one. Either a descendant's paragraph needed one of the
 * "citizen despite death of parent" subsections to reach them, which is what
 * `via` records, or the person was themselves put inside section 3(1) by an
 * amendment they did not live to see.
 */
function deceasedAncestors(statuses: Status[]): Status[] {
  const ids = new Set<string>();
  statuses.forEach((status, index) => {
    if (status.via !== null && index > 0) ids.add(statuses[index - 1].personId);
    if (diedBeforeTheirRemedy(status)) ids.add(status.personId);
  });
  return statuses.filter((status) => ids.has(status.personId));
}

/**
 * A claim that runs through a deceased ancestor, ATIP pp. 133 to 134.
 *
 * The Act's own bridges are subsections 3(1.2) to 3(1.5), and 3(1.5) is the
 * narrowest of them: it reaches only an ancestor who would have become a
 * citizen "as a result of the coming into force of" Bill C-3, which leaves out
 * one whose status was corrected in 2009 or 2015 and who died before that.
 * IRCC's guidance closes the gap by instruction rather than by statute, and
 * that distinction is worth stating: it is what an officer is told to do, not
 * what the Act says in terms.
 */
export function deceasedAncestorAdvisory(statuses: Status[]): Advisory | null {
  const hit = deceasedAncestors(statuses);
  if (hit.length === 0) return null;

  const names = hit.map((s) => `${s.label} died on ${s.deathDate}`).join("; ");
  const who = hit.map((s) => s.label).join(" and ");

  return {
    id: "deceased-ancestor",
    title: "A death in the line does not break this claim",
    detail: `${names}. IRCC's guidance directs decision-makers to assess whether the applicant's "parent, grandparent, or ancestor would have become a Canadian citizen under the 2009, 2015 or 2025 amendments to the Act, were it not for their death", and says it is "intended to ensure that applicants are not refused a citizenship certificate solely on the basis that their parent or other ancestor through whom they derive citizenship died prior to being able to benefit from legislative amendments that would have defined them as a Canadian citizen". The classification above is worked out on that basis. Where the Act carries the claim itself it says which subsection did it, 3(1.2) to 3(1.5); where it does not, because 3(1.5) reaches only an ancestor who would have become a citizen as a result of Bill C-3 itself, what covers the claim is the guidance rather than the words of the provision.`,
    action: `The guidance turns on "where the evidence supports that the deceased ancestor would have been a citizen", so that evidence is the thing an officer needs from you. For ${who}, that means the record of the birth or naturalisation in Canada, and whatever shows whether and when they took another nationality. A deceased person is not issued a certificate of their own, so the documents are the whole of it.`,
    sourceId: "atip-1a-2025-14201",
    personIds: hit.map((s) => s.personId),
  };
}

/**
 * A (q) or an (r) beyond the first generation abroad, ATIP pp. 134 to 136.
 *
 * The paragraph's parent test is literal: "a parent who became a citizen on
 * that day under the Canadian Citizenship Act, S.C. 1946, c. 15". Nobody
 * remedied by a later amendment did that in fact, which is what made the second
 * generation look doubtful and put a (q) whose parent is also a (q) in question
 * at all. The guidance answers it: a parent deemed a citizen as of 1 January
 * 1947 under subsection 3(7) counts, and a (q) is exactly such a parent.
 */
export function derivedParagraphAdvisory(statuses: Status[]): Advisory | null {
  const hit = statuses.filter(
    (s) =>
      (s.paragraph === "q" || s.paragraph === "r") && s.generationAbroad >= 2,
  );
  if (hit.length === 0) return null;

  // The case that was actually in doubt, and the one people arrive knowing the
  // name of: a (q) whose own parent is a (q).
  const consecutive = statuses.filter(
    (s, i) => hit.includes(s) && i > 0 && statuses[i - 1].paragraph === s.paragraph,
  );

  const subject = hit
    .map((s) => `${s.label} is a (${s.paragraph}) born in generation ${s.generationAbroad} outside Canada`)
    .join("; ");

  return {
    id: "derived-paragraph",
    title:
      consecutive.length > 0
        ? `IRCC's guidance covers a (${consecutive[0].paragraph}) whose parent is also a (${consecutive[0].paragraph})`
        : "IRCC's guidance covers this paragraph beyond the first generation",
    detail: `${subject}. IRCC's guidance on paragraph 3(1)(q) says that persons "whose parents would have been recognized as citizens as a result of amendments to the Citizenship Act under Bill C-24 and who were deemed to be citizens as of January 1, 1947, under subsection 3(7) of the Act" are captured by it, and that "these persons should be considered a parent who would have become a citizen on January 1, 1947 under the Canadian Citizenship Act, S.C. 1946, c. 15 for the purposes of recognizing their child as a Canadian citizen under paragraph 3(1)(q)". A (k), (m), (o) or (q) parent is deemed a citizen as of 1 January 1947 by subsection 3(7), so the parent test is met and the paragraph reaches past the first generation. One thing to know: IRCC's published program delivery instructions still describe 3(1)(q) as a first-generation paragraph. The guidance above is internal, later, and specific to this question, and it is what this tool follows.`,
    sourceId: "atip-1a-2025-14201",
    personIds: hit.map((s) => s.personId),
  };
}

/**
 * What the file has to prove about the anchor, and who the proof has to come
 * from, from the one procedural fairness letter that says so in terms.
 *
 * This one is not about the Act at all, which is why it is here rather than in
 * a rule. Every paragraph in a pre-1947 chain rests on a birth in Canada or in
 * Newfoundland, that birth is the oldest document in the file and the hardest
 * to source, and the letter published in June 2026 shows what happens when it
 * is sourced from the wrong place: an approved proof reopened, and the
 * certificate called in. The applicant's paragraph was never in dispute.
 *
 * Fires on the anchor's birth predating its own pivot date, which is the case
 * where civil registration is patchy or absent and a family reaches for a
 * genealogy site instead.
 */
export function documentaryStandardAdvisory(statuses: Status[]): Advisory | null {
  const anchors = statuses.filter(
    (s) => s.place !== "abroad" && isBefore(s.birthDate, pivotFor(s.place)),
  );
  if (anchors.length === 0) return null;

  const who = anchors
    .map(
      (s) =>
        `${s.label} was born in ${s.place === "newfoundland" ? "Newfoundland" : "Canada"} on ${s.birthDate}`,
    )
    .join("; ");

  return {
    id: "documentary-standard",
    title: "The anchor's birth record is the document IRCC goes after",
    detail: `${who}, and that birth is what every paragraph below it rests on. A procedural fairness letter published in June 2026 shows the standard being applied to exactly this document. Every record the applicant had filed for that generation was marked "Third Party Source"; the letter says they "are not from acceptable source authorities responsible for creating or maintaining historical records, such as civil registries, vital statistics agencies, or other authorized government bodies as listed in the application instructions", and separately that the "submissions do not include sufficient explanations as to why source documents could not be obtained nor was there sufficient evidence of efforts made to obtain the documents". On that footing IRCC wrote that a proof it had already approved was "approved in error". Two things are worth taking from it. The objection was evidentiary from beginning to end, with no paragraph of the Act in dispute. And a baptismal record taken from a provincial archive's own digital collection was among those refused, so an archive's website is not by itself the source authority being asked for.`,
    action: `Order the birth on record from the office or archive that holds the register, in the form that office issues, and file that rather than a copy of it from anywhere else. Where the record cannot be had, the letter says what is missing from a file like that: an explanation of why, and evidence of the effort made. So put the negative search result in, and your own account of what you searched. A record you cannot read is treated as a record you have not filed, and one of the documents in that file was refused as illegible as well as third-party.`,
    documents: DOCUMENTS["birth-in-canada"],
    sourceId: "pfl-surrender-thread",
    personIds: anchors.map((s) => s.personId),
  };
}

export function buildAdvisories(statuses: Status[]): Advisory[] {
  return [
    deceasedAncestorAdvisory(statuses),
    derivedParagraphAdvisory(statuses),
    documentaryStandardAdvisory(statuses),
  ].filter((a): a is Advisory => a !== null);
}
