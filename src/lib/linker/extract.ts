import { ALIASES } from "./dictionary";

/* ------------------------------------------------------------------ *
 * extract.ts — cheap entity extraction. No LLM: proper-noun phrases +
 * an alias dictionary. The scorer does precise relevance downstream, so
 * this only needs decent recall, not precision.
 * ------------------------------------------------------------------ */

export type EntityType = "person" | "team" | "organization" | "league" | "policy" | "asset" | "other";
export type ExtractedEntity = { name: string; normalizedName: string; type: EntityType };

export const normalizeName = (s: string) =>
  s.toLowerCase().replace(/[.''`]/g, "").replace(/\s+/g, " ").trim();

const STOP = new Set([
  "the", "a", "an", "this", "that", "these", "those", "it", "he", "she", "they",
  "report", "reports", "rumor", "breaking", "update", "sources", "per", "via",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  "january", "february", "march", "april", "may", "june", "july", "august",
  "september", "october", "november", "december",
]);

/** Runs of Capitalized Words → candidate proper-noun phrases. */
function properNounPhrases(text: string): string[] {
  const out: string[] = [];
  let run: string[] = [];
  for (const raw of text.split(/\s+/)) {
    const w = raw.replace(/[^A-Za-z0-9'.-]/g, "");
    const isCap = /^[A-Z][A-Za-z'.-]+$/.test(w) && !STOP.has(w.toLowerCase());
    if (isCap) run.push(w);
    else { if (run.length) out.push(run.join(" ")); run = []; }
  }
  if (run.length) out.push(run.join(" "));
  return out.filter((p) => p.replace(/\s/g, "").length > 2);
}

export function extractEntities(text: string): ExtractedEntity[] {
  const found = new Map<string, ExtractedEntity>();
  const add = (name: string, type: EntityType) => {
    const norm = normalizeName(name);
    if (norm.length < 3) return;
    // dictionary takes precedence (canonical name + correct type)
    const dict = ALIASES[norm];
    if (dict) found.set(normalizeName(dict.canonical), { name: dict.canonical, normalizedName: normalizeName(dict.canonical), type: dict.type });
    else if (!found.has(norm)) found.set(norm, { name, normalizedName: norm, type });
  };

  // 1. proper-noun phrases (people, teams, orgs)
  for (const p of properNounPhrases(text)) add(p, "other");

  // 2. alias scan (catches lowercase / symbol forms like "bitcoin", "the fed")
  const lower = ` ${text.toLowerCase()} `;
  for (const alias of Object.keys(ALIASES)) {
    if (lower.includes(` ${alias} `) || lower.includes(`${alias} `) || lower.includes(` ${alias}`)) {
      const d = ALIASES[alias];
      add(d.canonical, d.type);
    }
  }

  return [...found.values()];
}
