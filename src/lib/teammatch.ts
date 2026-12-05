const STOP = new Set([
  "fc", "cf", "afc", "sc", "ac", "as", "ss", "ssc", "sv", "fsv", "tsg", "vfl", "de", "la", "le", "del", "cd", "ud", "rc", "rcd",
  "club", "calcio", "football", "the", "bk", "if", "fk", "sk", "nk", "us", "acf", "ogc", "stade", "sd", "ca", "cp", "sl", "and",
]);

const TOKEN_SYNONYMS: Record<string, string> = {
  munich: "munchen", muenchen: "munchen", koeln: "koln", cologne: "koln", internazionale: "inter",
  utd: "united", st: "saint", milano: "milan", gladbach: "monchengladbach", moenchengladbach: "monchengladbach",
  wolves: "wolverhampton", spurs: "tottenham", sporting: "sporting", turkiye: "turkey",
};

/** whole-name aliases after normalisation */
const ALIASES: Record<string, string> = {
  "inter milan": "inter",
  "internazionale milano": "inter",
  "inter milano": "inter",
  "man united": "manchester united",
  "man city": "manchester city",
  "psg": "paris saint germain",
  "nottingham": "nottingham forest",
  "athletic bilbao": "athletic",
  "united states": "usa",
  "korea republic": "south korea",
  "czechia": "czech republic",
  "ir iran": "iran",
  "cote d ivoire": "ivory coast",
  "bosnia herzegovina": "bosnia and herzegovina",
  "china pr": "china",
  "cape verde islands": "cape verde",
  "atletico": "atletico madrid",
  "athletic bilbao club": "athletic",
  "betis": "real betis balompie",
  "real betis": "real betis balompie",
  "celta vigo": "celta",
  "rc celta": "celta",
  "brighton hove albion": "brighton and hove albion",
  "wolverhampton wanderers": "wolverhampton",
  "tottenham hotspur": "tottenham",
  "newcastle": "newcastle united",
  "west ham": "west ham united",
  "psv": "psv eindhoven",
  "borussia monchengladbach": "monchengladbach",
  "1899 hoffenheim": "hoffenheim",
  "tsg hoffenheim": "hoffenheim",
};

export function tokens(name: string): string[] {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ß/g, "ss")
    .replace(/ø/gi, "o")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((t) => t && !/^\d+$/.test(t))
    .map((t) => TOKEN_SYNONYMS[t] ?? t)
    .filter((t) => !STOP.has(t));
}

export function normalizeTeam(name: string): string {
  const n = tokens(name).join(" ");
  return ALIASES[n] ?? n;
}

/** Maps team names from one source (API-Football) to the names used in the history data */
export class TeamMatcher {
  private entries: { name: string; norm: string; tok: Set<string> }[];
  constructor(names: Iterable<string>) {
    this.entries = [...new Set(names)].map((name) => {
      const norm = normalizeTeam(name);
      return { name, norm, tok: new Set(norm.split(" ")) };
    });
  }

  find(name: string): string | null {
    const norm = normalizeTeam(name);
    const exact = this.entries.find((e) => e.norm === norm);
    if (exact) return exact.name;
    const tok = new Set(norm.split(" ").filter(Boolean));
    if (!tok.size) return null;
    let best = 0, second = 0, bestName: string | null = null;
    for (const e of this.entries) {
      let inter = 0;
      for (const t of tok) if (e.tok.has(t)) inter++;
      if (!inter) continue;
      const union = tok.size + e.tok.size - inter;
      let score = inter / union;
      if (inter === tok.size || inter === e.tok.size) score = Math.max(score, 0.8);
      if (score > best) {
        second = best;
        best = score;
        bestName = e.name;
      } else if (score > second) second = score;
    }
    return best >= 0.6 && best > second ? bestName : null;
  }
}
