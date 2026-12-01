const EMAIL = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const BAD = ["sentry", "example.", "wixpress", ".png", ".jpg", ".webp", "domain.com"];
const UA = "Mozilla/5.0 (compatible; AI-Sales-Agent/1.0)";

export type SocialPresence = {
  facebook: string | null;
  instagram: string | null;
  email: string | null;
  // Best-effort read of how visible the business is online with no site of its own:
  // "none" - no Facebook/Instagram found at all, "some" - one profile found,
  // "active" - both found. Not a guarantee - free search, no login, no follower counts.
  grade: "none" | "some" | "active";
};

// Finds a business's Facebook/Instagram page via a free, no-key web search (DuckDuckGo's
// HTML endpoint), since there's no site to read a "find us on" link from. Best-effort only -
// public search results, not a guarantee the right page is found.
async function findSocialLinks(name: string, city: string): Promise<{ facebook: string | null; instagram: string | null }> {
  const links: { facebook: string | null; instagram: string | null } = { facebook: null, instagram: null };
  try {
    const query = `"${name.trim()}" ${city.trim()} (facebook.com OR instagram.com)`;
    const res = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, {
      signal: AbortSignal.timeout(6000),
      headers: { "User-Agent": UA },
    });
    const html = await res.text();
    for (const m of html.matchAll(/uddg=([^"&]+)/g)) {
      let url: string;
      try { url = decodeURIComponent(m[1]); } catch { continue; }
      if (!links.facebook && /^https?:\/\/(www\.)?facebook\.com\/[^/?]+\/?$/i.test(url) && !/login|sharer|plugins/i.test(url)) {
        links.facebook = url.split("?")[0];
      }
      if (!links.instagram && /^https?:\/\/(www\.)?instagram\.com\/[^/?]+\/?$/i.test(url) && !/accounts\/login/i.test(url)) {
        links.instagram = url.split("?")[0];
      }
      if (links.facebook && links.instagram) break;
    }
  } catch {}
  return links;
}

// Public social pages mostly wall off real content behind a login, so this often comes back
// empty - that's expected, not a bug. When a business does list an email in a public bio it's
// a free win; everything else still gets the "found you on social" framing from the grade.
async function scanPageForEmail(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": UA } });
    const text = await res.text();
    const match = (text.match(EMAIL) || []).find((email) => !BAD.some((bad) => email.toLowerCase().includes(bad)));
    return match ? match.toLowerCase() : null;
  } catch {
    return null;
  }
}

export async function findSocialPresence(name: string, city: string): Promise<SocialPresence> {
  const links = await findSocialLinks(name, city || "");
  let email: string | null = null;
  if (links.facebook) email = await scanPageForEmail(links.facebook);
  if (!email && links.instagram) email = await scanPageForEmail(links.instagram);
  const count = (links.facebook ? 1 : 0) + (links.instagram ? 1 : 0);
  const grade: SocialPresence["grade"] = count === 0 ? "none" : count === 1 ? "some" : "active";
  return { facebook: links.facebook, instagram: links.instagram, email, grade };
}
