// Australian Business Register "ABN Lookup" - a free government web service that confirms a
// business is actually registered (and still active), not a paid data vendor. Needs a GUID you
// register for yourself at https://abr.business.gov.au/Tools/WebServices (free, instant) - set
// as ABN_LOOKUP_GUID. Leaving it unset disables this entirely; nothing else depends on it.
export type AbnResult = { abn: string; name: string; status: "Active" | "Cancelled" | null; score: number };

const MIN_MATCH_SCORE = 85;

function stripJsonpWrapper(text: string): string {
  const match = /^[^(]*\(([\s\S]*)\)\s*;?\s*$/.exec(text.trim());
  return match ? match[1] : text;
}

// Only trusts a single, confidently-matched result - a weak/ambiguous name match would attach
// the wrong ABN to a lead, which is worse than having none.
export async function lookupAbn(businessName: string): Promise<AbnResult | null> {
  const guid = process.env.ABN_LOOKUP_GUID?.trim();
  if (!guid || !businessName?.trim()) return null;
  try {
    const url = `https://abr.business.gov.au/json/MatchingNames.aspx?${new URLSearchParams({
      name: businessName.trim(), maxResults: "5", guid,
    })}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    const text = await res.text();
    const data = JSON.parse(stripJsonpWrapper(text));
    const names: any[] = Array.isArray(data?.Names) ? data.Names : [];
    if (!names.length) return null;
    const best = names.reduce((a, b) => (Number(b?.Score) > Number(a?.Score) ? b : a));
    const score = Number(best?.Score) || 0;
    if (score < MIN_MATCH_SCORE || !best?.Abn) return null;
    return {
      abn: String(best.Abn),
      name: String(best.Name || businessName),
      status: best.IsCurrentIndicator === "Y" ? "Active" : best.IsCurrentIndicator === "N" ? "Cancelled" : null,
      score,
    };
  } catch {
    return null;
  }
}
