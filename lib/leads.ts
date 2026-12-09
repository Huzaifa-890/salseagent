import { run, getSetting, setSetting } from "./db";
import { buildAudit, scoreLead, classifyLead, discoverySource, type AuditResult } from "./audit";
import { emailDomainAcceptsMail } from "./emailVerify";
import { lookupAbn } from "./abn";

const EMAIL = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const VALID_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BAD = ["sentry", "example.", "wixpress", ".png", ".jpg", ".webp", "domain.com"];
const UA = { "User-Agent": "AI-Sales-Agent/1.0", Accept: "application/json" };
const MAX_LEADS = 20;
const MAX_CSV_ROWS = 500;
const INSERT_LEAD_SQL = `INSERT OR IGNORE INTO leads(
  place_id,name,niche,city,website,phone,email,rating,reviews,status,name_key,address
)
SELECT ?,?,?,?,?,?,?,?,?,?,?,?
WHERE NOT EXISTS (
  SELECT 1 FROM leads WHERE email=? OR website=? OR (name_key!='' AND city=? AND name_key=?)
)`;

// OSM and Google can return the same business under slightly different name strings with no
// email/website overlap to catch it on - normalizing away punctuation and common corporate
// filler words ("Eagle Plumbing Services" vs "Eagle Plumbing Pty Ltd") lets the insert's own
// WHERE NOT EXISTS catch that case too, atomically, the same way it already does for email/site.
function nameKey(name: string): string {
  return name.toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\b(pty|ltd|llc|inc|co|corp|corporation|group|services|service|the)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// What kind of lead the scraper should look for:
// - any: no filtering, take whatever comes back first.
// - no_website: businesses with no site listed at all (the easiest "you need a website" pitch).
// - has_website: businesses that do have a site, regardless of quality.
// - needs_improvement: businesses with a site that our quick audit finds real problems with
//   (slow, no HTTPS, not mobile-friendly, etc.) - these get audited inline while scraping.
export type LeadType = "any" | "no_website" | "has_website" | "needs_improvement";
export const LEAD_TYPES: LeadType[] = ["any", "no_website", "has_website", "needs_improvement"];

// "High quality" is a best-effort filter, not a guarantee - no scraper can promise a lead
// converts. It keeps only businesses that are actually reachable (valid email + phone) and
// score at least QUALITY_MIN_SCORE on the same deterministic signals used everywhere else
// (missing/broken site, review count, phone on file), so what gets through is the strongest,
// most contactable subset rather than every match for the niche/city.
const QUALITY_MIN_SCORE = 7;

// Two real (not just heuristic) legitimacy checks for "high quality" mode: the resolved
// email's domain must actually be able to receive mail (catches dead/typo'd domains a regex
// can't), and - when ABN_LOOKUP_GUID is configured - a confident ABN name match that comes
// back explicitly "Cancelled" is a strong real-world signal the business has closed, so that
// alone disqualifies it. A low-confidence/no ABN match is inconclusive, not disqualifying -
// the free government register doesn't cover every small business, so absence of a match
// isn't evidence of absence.
async function isVerifiedLegit(email: string, name: string): Promise<boolean> {
  if (!(await emailDomainAcceptsMail(email))) return false;
  const abn = await lookupAbn(name).catch(() => null);
  if (abn?.status === "Cancelled") return false;
  return true;
}

type LeadRecord = {
  placeId: string | null;
  name: string;
  niche: string;
  city: string;
  website?: string | null;
  phone?: string | null;
  email?: string | null;
  rating?: number | null;
  reviews?: number | null;
  address?: string | null;
  emailVerified?: boolean | null;
  _audit?: AuditResult;
};

type JsonRequestOptions = { method?: "GET" | "POST"; headers?: Record<string, string>; body?: string };

export function formatErrorDetails(error: unknown): string {
  const messages: string[] = [];
  const seen = new Set<object>();
  function visit(value: unknown, label = "") {
    if (value && typeof value === "object") {
      if (seen.has(value)) return;
      seen.add(value);
      const err = value as Error & { code?: unknown; cause?: unknown; errors?: unknown };
      const details = [err.name || "Error", err.message, typeof err.code === "string" ? `code ${err.code}` : ""].filter(Boolean);
      messages.push(`${label}${details.join(" ") || String(value)}`);
      if (err.cause !== undefined) visit(err.cause, "cause: ");
      if (Array.isArray(err.errors)) err.errors.forEach((nested, index) => visit(nested, `errors[${index}]: `));
    } else messages.push(`${label}${String(value)}`);
  }
  visit(error);
  return messages.join("; ");
}

async function fetchJson(source: string, url: string, options: JsonRequestOptions = {}, timeoutMs = 8000, attempts = 2): Promise<any> {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, { ...options, headers: { ...UA, ...options.headers }, signal: AbortSignal.timeout(timeoutMs) });
      const text = await response.text();
      let data: any;
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        const error = new Error(`${source} returned invalid JSON (HTTP ${response.status}): ${text.slice(0, 250)}`);
        (error as Error & { retryable?: boolean }).retryable = response.status === 429 || response.status >= 500;
        throw error;
      }
      if (data.error) {
        const message = typeof data.error.message === "string" ? data.error.message : JSON.stringify(data.error);
        const error = new Error(`${source} API error (HTTP ${response.status}): ${message}`);
        (error as Error & { retryable?: boolean }).retryable = false;
        throw error;
      }
      if (!response.ok) {
        const message = typeof data.remark === "string" ? data.remark : text.slice(0, 250) || response.statusText;
        const error = new Error(`${source} returned HTTP ${response.status}: ${message}`);
        (error as Error & { retryable?: boolean }).retryable = response.status === 429 || response.status >= 500;
        throw error;
      }
      if (source === "Overpass" && typeof data.remark === "string") {
        const error = new Error(`Overpass returned an error: ${data.remark}`);
        (error as Error & { retryable?: boolean }).retryable = true;
        throw error;
      }
      return data;
    } catch (error) {
      const retryable = (error as Error & { retryable?: boolean })?.retryable !== false;
      if (!retryable || attempt === attempts) throw new Error(`${source} request failed after ${attempt} attempt${attempt === 1 ? "" : "s"}: ${formatErrorDetails(error)}`);
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }
  throw new Error(`${source} request failed.`);
}

async function getEmail(site?: string | null) {
  if (!site) return null;
  for (const path of ["", "/contact", "/contact-us"]) {
    try {
      const response = await fetch(site.replace(/\/$/, "") + path, { signal: AbortSignal.timeout(4000), headers: { "User-Agent": UA["User-Agent"] } });
      const match = ((await response.text()).match(EMAIL) || []).find((email) => !BAD.some((bad) => email.toLowerCase().includes(bad)));
      if (match) return match.toLowerCase();
    } catch {}
  }
  return null;
}

function normalizeWebsite(site?: string | null) {
  const value = site?.trim();
  if (!value) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export type InsertResult = { added: number; duplicates: number };

async function insertLeads(leads: LeadRecord[]): Promise<InsertResult> {
  if (!leads.length) return { added: 0, duplicates: 0 };
  let added = 0;
  for (const lead of leads) {
    const candidateEmail = lead.email?.trim().toLowerCase() || null;
    const email = candidateEmail && VALID_EMAIL.test(candidateEmail) ? candidateEmail : null;
    const website = normalizeWebsite(lead.website);
    const audit = lead._audit;
    const phone = lead.phone?.trim() || null;
    const reachable = !!email || !!phone;
    const status = audit ? (reachable ? "audited" : "unreachable") : email ? "new" : "no_email";
    const key = nameKey(lead.name);
    const result = await run(INSERT_LEAD_SQL, [
      lead.placeId, lead.name, lead.niche, lead.city, website, phone,
      email, lead.rating ?? null, lead.reviews ?? null, status, key, lead.address?.trim() || null,
      email, website, lead.city, key,
    ]);
    const rowsAffected = Number(result.rowsAffected);
    added += rowsAffected;
    // The lead was already audited while scraping (needs_improvement mode) - save the
    // result now instead of making the "Audit pending" step repeat the same work.
    if (rowsAffected > 0 && audit && lead.placeId) {
      const score = scoreLead({ website, reviews: lead.reviews, phone }, audit.problems);
      const c = classifyLead({ email, phone, website }, audit, discoverySource(lead.placeId));
      const facebook = audit.tech?.social?.facebook || null, instagram = audit.tech?.social?.instagram || null;
      const emailVerified = lead.emailVerified === undefined ? null : lead.emailVerified === null ? null : lead.emailVerified ? 1 : 0;
      await run("UPDATE leads SET audit_json=?, lead_score=?, problems=?, temperature=?, est_price=?, what_to_offer=?, sources=?, facebook=?, instagram=?, email_verified=? WHERE place_id=?",
        [JSON.stringify(audit), score, audit.problems.map((p) => p.issue).join("; "), c.temperature, c.est_price, c.what_to_offer, c.sources, facebook, instagram, emailVerified, lead.placeId]);
    }
  }
  // A lead that didn't insert wasn't dropped silently - the UNIQUE(place_id) constraint or the
  // WHERE NOT EXISTS(email/website) guard caught a business already in the table.
  return { added, duplicates: leads.length - added };
}

type ScrapeCandidate = {
  placeId: string; name: string; website: string | null; phone: string | null;
  rawEmail?: string | null; rating?: number | null; reviews?: number | null; address?: string | null;
};

// Builds a readable street address from OSM's separate addr:* tags when there's no single
// addr:full tag already - most OSM-tagged businesses only carry the split form.
function osmAddress(tags: Record<string, string>): string | null {
  if (tags["addr:full"]) return tags["addr:full"];
  const parts = [
    [tags["addr:housenumber"], tags["addr:street"]].filter(Boolean).join(" "),
    tags["addr:suburb"] || tags["addr:city"],
    tags["addr:state"],
    tags["addr:postcode"],
  ].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

// Filters a raw candidate pool down to the requested lead type and, when `highQuality` is
// set, down further to businesses that are actually reachable (a resolved email - required,
// since the whole outreach pipeline runs on email) and score well (phone/reviews are scoring
// bonuses, not a hard requirement - most free OSM listings don't carry a phone tag at all).
// Live auditing/email-lookup (bounded in count and time) only happens when it's actually
// needed: for "needs_improvement", or for any type once quality scoring requires it.
async function selectByLeadType(
  candidates: ScrapeCandidate[], leadType: LeadType, limit: number, highQuality: boolean, city: string
): Promise<(ScrapeCandidate & { _audit?: AuditResult; resolvedEmail?: string | null; emailVerified?: boolean | null })[]> {
  let pool = candidates;
  if (leadType === "no_website") pool = pool.filter((c) => !c.website);
  else if (leadType === "has_website" || leadType === "needs_improvement") pool = pool.filter((c) => !!c.website);

  // "no_website" always audits - that's what triggers the social (Facebook/Instagram) lookup
  // that can resolve an email when there's no site to scrape one from.
  const mustAudit = leadType === "needs_improvement" || leadType === "no_website" || highQuality;
  if (!mustAudit) return pool.slice(0, limit);

  const withoutSite = pool.filter((c) => !c.website);
  const withSite = pool.filter((c) => !!c.website);
  const noSiteBudget = Math.min(withoutSite.length, Math.max(limit * 3, 8));
  const auditBudget = Math.min(withSite.length, Math.max(limit * 3, 8));
  const deadline = Date.now() + 35000; // stay well inside the route's 60s budget
  const chosen: (ScrapeCandidate & { _audit?: AuditResult; resolvedEmail?: string | null; emailVerified?: boolean | null })[] = [];

  // No website to crawl for a contact email - the audit itself tries a free social lookup
  // (Facebook/Instagram) and may resolve one from there instead.
  for (const candidate of withoutSite.slice(0, noSiteBudget)) {
    if (chosen.length >= limit || Date.now() > deadline) break;
    const audit = await buildAudit(candidate.name, null, city);
    const resolvedEmail = candidate.rawEmail || audit.tech?.social_email || null;
    if (highQuality && !resolvedEmail) continue;
    const verified = highQuality && resolvedEmail ? await isVerifiedLegit(resolvedEmail, candidate.name) : null;
    if (highQuality && resolvedEmail && !verified) continue;
    const score = scoreLead({ website: null, reviews: candidate.reviews, phone: candidate.phone }, audit.problems);
    if (!highQuality || score >= QUALITY_MIN_SCORE) chosen.push({ ...candidate, _audit: audit, resolvedEmail, emailVerified: verified });
  }

  for (const candidate of withSite.slice(0, auditBudget)) {
    if (chosen.length >= limit || Date.now() > deadline) break;
    try {
      const audit = await buildAudit(candidate.name, candidate.website, city);
      if (leadType === "needs_improvement" && audit.problems.length === 0) continue; // site already looks fine
      if (highQuality) {
        const score = scoreLead({ website: candidate.website, reviews: candidate.reviews, phone: candidate.phone }, audit.problems);
        if (score < QUALITY_MIN_SCORE) continue;
        const email = candidate.rawEmail || await getEmail(candidate.website);
        if (!email) continue; // not actually contactable - doesn't count as a quality lead
        if (!(await isVerifiedLegit(email, candidate.name))) continue;
        chosen.push({ ...candidate, _audit: audit, resolvedEmail: email, emailVerified: true });
      } else {
        chosen.push({ ...candidate, _audit: audit, emailVerified: null });
      }
    } catch {}
  }
  return chosen.slice(0, limit);
}

// Business category -> OSM tag filters. Niches not listed here fall back to a name search.
const CATEGORY_TAGS: Record<string, string[]> = {
  dentist: ['["amenity"="dentist"]', '["healthcare"="dentist"]'],
  dentists: ['["amenity"="dentist"]', '["healthcare"="dentist"]'],
  doctor: ['["amenity"="doctors"]', '["healthcare"="doctor"]'],
  doctors: ['["amenity"="doctors"]', '["healthcare"="doctor"]'],
  restaurant: ['["amenity"="restaurant"]'],
  cafe: ['["amenity"="cafe"]'],
  hotel: ['["tourism"="hotel"]'],
  plumber: ['["craft"="plumber"]'],
  electrician: ['["craft"="electrician"]'],
  lawyer: ['["office"="lawyer"]'],
  hairdresser: ['["shop"="hairdresser"]'],
  mechanic: ['["shop"="car_repair"]'],
  accountant: ['["office"="accountant"]'],
  gym: ['["leisure"="fitness_centre"]'],
  vet: ['["amenity"="veterinary"]'],
  bakery: ['["shop"="bakery"]'],

  // Trades
  painter: ['["craft"="painter"]'],
  roofer: ['["craft"="roofer"]'],
  carpenter: ['["craft"="carpenter"]'],
  locksmith: ['["shop"="locksmith"]', '["craft"="locksmith"]'],
  builder: ['["craft"="builder"]'],
  landscaper: ['["craft"="gardener"]', '["shop"="garden_centre"]'],
  gardener: ['["craft"="gardener"]'],
  pool: ['["craft"="pool_service"]'],

  // Health & wellness
  physio: ['["healthcare"="physiotherapist"]'],
  physiotherapist: ['["healthcare"="physiotherapist"]'],
  chiropractor: ['["healthcare"="chiropractor"]'],
  optometrist: ['["healthcare"="optometrist"]', '["shop"="optician"]'],
  pharmacy: ['["amenity"="pharmacy"]'],
  chemist: ['["amenity"="pharmacy"]'],
  massage: ['["shop"="massage"]'],
  spa: ['["leisure"="spa"]'],

  // Beauty & personal care
  beautician: ['["shop"="beauty"]'],
  "beauty salon": ['["shop"="beauty"]'],
  nails: ['["shop"="beauty"]'],
  "nail salon": ['["shop"="beauty"]'],
  tattoo: ['["shop"="tattoo"]'],
  barber: ['["shop"="hairdresser"]'],

  // Retail
  florist: ['["shop"="florist"]'],
  jeweller: ['["shop"="jewelry"]'],
  jewelry: ['["shop"="jewelry"]'],
  bookstore: ['["shop"="books"]'],
  "clothing store": ['["shop"="clothes"]'],
  boutique: ['["shop"="clothes"]'],
  butcher: ['["shop"="butcher"]'],
  supermarket: ['["shop"="supermarket"]'],
  bicycle: ['["shop"="bicycle"]'],
  "bike shop": ['["shop"="bicycle"]'],
  hardware: ['["shop"="hardware"]'],
  furniture: ['["shop"="furniture"]'],
  "pet shop": ['["shop"="pet"]'],
  "pet grooming": ['["shop"="pet_grooming"]'],

  // Automotive
  "car wash": ['["amenity"="car_wash"]'],
  "tyre shop": ['["shop"="tyres"]'],
  tyres: ['["shop"="tyres"]'],

  // Professional services
  "real estate agent": ['["office"="estate_agent"]'],
  "real estate": ['["office"="estate_agent"]'],
  realtor: ['["office"="estate_agent"]'],
  insurance: ['["office"="insurance"]'],
  architect: ['["office"="architect"]'],
  "financial advisor": ['["office"="financial_advisor"]'],
  "travel agency": ['["shop"="travel_agency"]'],

  // Everyday services
  laundry: ['["shop"="laundry"]'],
  "dry cleaner": ['["shop"="dry_cleaning"]'],
  "driving school": ['["amenity"="driving_school"]'],
  childcare: ['["amenity"="childcare"]'],
  daycare: ['["amenity"="childcare"]'],
  photographer: ['["craft"="photographer"]', '["shop"="photo"]'],
};

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/"/g, '\\"');
}

// The public Overpass API has a few interchangeable free mirrors; the main one
// occasionally reports "at capacity". Try each in turn before giving up.
const OVERPASS_MIRRORS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

async function queryOverpass(query: string) {
  let lastError: unknown;
  for (const url of OVERPASS_MIRRORS) {
    try {
      // One attempt per mirror - cycling mirrors IS the retry strategy, no need to double up.
      // Kept well under serverless function duration limits so a slow/overloaded mirror fails
      // over to the next one instead of eating the whole request budget on one dead end.
      return await fetchJson("Overpass", url, {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ data: query }).toString(),
      }, 10000, 1);
    } catch (err) { lastError = err; }
  }
  throw lastError;
}

type SourceResult = { leads: LeadRecord[]; found: number; matched: number };

async function findOsmLeads(niche: string, city: string, limit: number, leadType: LeadType, highQuality: boolean): Promise<SourceResult> {
  const search = new URLSearchParams({ q: `${city}, Australia`, format: "jsonv2", limit: "1" });
  const places = await fetchJson("Nominatim", `https://nominatim.openstreetmap.org/search?${search}`, {}, 6000, 1);
  const place = Array.isArray(places) ? places[0] : undefined;
  if (!place) throw new Error(`Nominatim could not find "${city}". Check the city name and try again.`);

  const lat = Number(place.lat), lon = Number(place.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error(`Nominatim returned no usable coordinates for "${city}".`);

  const normalizedNiche = niche.trim().toLowerCase();
  const filters = CATEGORY_TAGS[normalizedNiche] || [`["name"~"${escapeRegex(niche.trim())}",i]`];
  // Filtering by website presence/quality happens after the raw fetch, so pull a bigger
  // candidate pool than `limit` whenever a specific lead type or quality filter was requested.
  const rawPoolSize = leadType === "any" && !highQuality ? limit * 3 : limit * 6;
  const poolCap = Math.min(rawPoolSize, 60);

  // A thin niche/city at 10km can leave the quality/type filter with too few candidates to
  // ever reach `limit`, even though real matches exist further out - widen the search radius
  // (instead of giving up after one query) until the raw pool looks big enough or time runs low.
  const seen = new Set<string>();
  const raw: { placeId: string; name: string; website: string | null; phone: string | null; rawEmail: string | null; address: string | null }[] = [];
  const widenDeadline = Date.now() + 20000; // leaves the rest of the route's 60s budget for selectByLeadType's own audits
  for (const radius of [10000, 25000, 50000]) {
    if (raw.length >= poolCap || Date.now() > widenDeadline) break;
    const selectors = filters.map((filter) => `nwr(around:${radius},${lat},${lon})${filter};`).join("");
    const query = `[out:json][timeout:15];(${selectors});out center tags ${poolCap};`;
    let result: any;
    try { result = await queryOverpass(query); } catch (err) { if (!raw.length) throw err; break; }
    const elements = Array.isArray(result.elements) ? result.elements : [];
    for (const element of elements) {
      const placeId = `osm:${element.type}:${element.id}`;
      if (seen.has(placeId)) continue;
      const tags = element.tags || {};
      const name = tags.name || "";
      if (!name) continue;
      seen.add(placeId);
      raw.push({
        placeId, name, website: normalizeWebsite(tags.website || tags["contact:website"]),
        phone: tags.phone || tags["contact:phone"] || null, rawEmail: tags.email || tags["contact:email"] || null,
        address: osmAddress(tags),
      });
    }
  }

  const selected = await selectByLeadType(raw, leadType, limit, highQuality, city);
  const leads = await Promise.all(selected.map(async (lead) => ({
    placeId: lead.placeId, name: lead.name, niche, city, website: lead.website, phone: lead.phone, address: lead.address,
    email: lead.resolvedEmail !== undefined ? lead.resolvedEmail : (lead.rawEmail || await getEmail(lead.website)),
    emailVerified: lead.emailVerified ?? null, _audit: lead._audit,
  })));
  return { leads, found: raw.length, matched: selected.length };
}

async function findGoogleLeads(niche: string, city: string, limit: number, leadType: LeadType, highQuality: boolean): Promise<SourceResult> {
  const pageSize = leadType === "any" && !highQuality ? limit : Math.min(limit * 4, 20);
  const result = await fetchJson("Google Places", "https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": process.env.GOOGLE_PLACES_KEY!.trim(),
      "X-Goog-FieldMask": "places.id,places.displayName,places.websiteUri,places.nationalPhoneNumber,places.rating,places.userRatingCount,places.formattedAddress",
    },
    body: JSON.stringify({ textQuery: `${niche} in ${city}`, pageSize }),
  });
  const raw = (result.places || [])
    .map((place: any) => ({
      placeId: place.id, name: place.displayName?.text || "", website: normalizeWebsite(place.websiteUri),
      phone: place.nationalPhoneNumber || null, rating: place.rating ?? null, reviews: place.userRatingCount ?? null,
      address: place.formattedAddress || null,
    }))
    .filter((lead: any) => lead.name);

  const selected = await selectByLeadType(raw, leadType, limit, highQuality, city);
  const leads = await Promise.all(selected.map(async (lead) => ({
    placeId: lead.placeId, name: lead.name, niche, city, website: lead.website, phone: lead.phone,
    rating: lead.rating, reviews: lead.reviews, address: lead.address,
    email: lead.resolvedEmail !== undefined ? lead.resolvedEmail : await getEmail(lead.website),
    emailVerified: lead.emailVerified ?? null, _audit: lead._audit,
  })));
  return { leads, found: raw.length, matched: selected.length };
}

// What the UI shows for "why didn't I get as many leads as I asked for": `requested` is what
// was typed in; `found` is how many businesses Overpass/Google returned nearby; `matched` is
// how many of those passed the lead-type/quality filter; `duplicates` is how many of the
// matches were already in the leads table (same email/website/place_id - skipped, not lost);
// `added` is what's actually new. added <= matched <= found, always, and the gaps are real
// data, not a bug - a thin niche/city or a strict filter can leave `found` itself small.
export type FindResult = { added: number; duplicates: number; matched: number; found: number; requested: number };

// Free-first lead sourcing: OpenStreetMap (Nominatim + Overpass) needs no API key and has no
// usage cost. Google Places only runs as a fallback, and only if a key is configured and OSM
// came back empty for this niche/city. `highQuality` is best-effort, not a guarantee - it keeps
// only leads with a resolved email + phone that score at least QUALITY_MIN_SCORE.
// OSM runs first always (free, no key needed). When GOOGLE_PLACES_KEY is configured, Google
// Places now tops up whatever OSM came short of `limit` by - not just a last-resort fallback
// for "OSM found literally nothing", so a configured key actually gets used on every thin
// OSM result instead of sitting idle until OSM fails outright.
export async function findLeads(niche: string, city: string, limit = 10, leadType: LeadType = "any", highQuality = false): Promise<FindResult> {
  if (!niche?.trim() || !city?.trim()) throw new Error("Enter both a niche and a city to find leads.");
  const boundedLimit = Math.max(1, Math.min(MAX_LEADS, Math.trunc(limit) || 10));
  const googleEnabled = Boolean(process.env.GOOGLE_PLACES_KEY?.trim());

  let osm: SourceResult | null = null;
  let osmError: unknown;
  try {
    osm = await findOsmLeads(niche.trim(), city.trim(), boundedLimit, leadType, highQuality);
  } catch (err) {
    osmError = err;
  }

  const osmIns = osm ? await insertLeads(osm.leads) : { added: 0, duplicates: 0 };
  const osmFound = osm?.found ?? 0, osmMatched = osm?.matched ?? 0;

  if (osmIns.added >= boundedLimit || !googleEnabled) {
    if (osm) return { added: osmIns.added, duplicates: osmIns.duplicates, matched: osmMatched, found: osmFound, requested: boundedLimit };
    throw osmError;
  }

  // OSM came up short of the requested count (or errored outright) - ask Google Places for
  // just the shortfall, so a paid key is only ever spent on what's actually missing.
  try {
    const google = await findGoogleLeads(niche.trim(), city.trim(), boundedLimit - osmIns.added, leadType, highQuality);
    const gIns = await insertLeads(google.leads);
    return {
      added: osmIns.added + gIns.added, duplicates: osmIns.duplicates + gIns.duplicates,
      matched: osmMatched + google.matched, found: osmFound + google.found, requested: boundedLimit,
    };
  } catch (googleError) {
    if (osm) return { added: osmIns.added, duplicates: osmIns.duplicates, matched: osmMatched, found: osmFound, requested: boundedLimit };
    throw osmError || googleError;
  }
}

// Self-driving lead sourcing: cycles through the configured niches x cities list so the
// agent keeps finding new leads on its own (via the UI "Run autopilot" button or the daily
// cron) without anyone typing a niche/city in each time. Leads-per-run, lead type and quality
// default to whatever's saved in Autopilot settings, so the daily cron picks them up automatically too.
export async function autoFindLeads(limitPerPair?: number, leadType?: LeadType, highQuality?: boolean) {
  const niches = (await getSetting("autopilot_niches", process.env.AUTOPILOT_NICHES || "")).split(",").map((s) => s.trim()).filter(Boolean);
  const cities = (await getSetting("autopilot_cities", process.env.AUTOPILOT_CITIES || "")).split(",").map((s) => s.trim()).filter(Boolean);
  if (!niches.length || !cities.length) return { niche: null, city: null, added: 0, note: "No autopilot niches/cities configured" };
  const pairs = niches.flatMap((n) => cities.map((c) => [n, c]));
  const idx = Number(await getSetting("autopilot_idx", "0")) % pairs.length;
  const [niche, city] = pairs[idx];
  await setSetting("autopilot_idx", String((idx + 1) % pairs.length));
  const limit = limitPerPair ?? (Number(await getSetting("autopilot_limit", "10")) || 10);
  const type = leadType ?? ((await getSetting("autopilot_lead_type", "any")) as LeadType);
  const quality = highQuality ?? (await getSetting("autopilot_quality", "1")) === "1";
  const result = await findLeads(niche, city, limit, type, quality);
  return { niche, city, ...result };
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { field += '"'; index++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') {
      if (field.trim()) throw new Error("Invalid CSV: a quote appeared inside an unquoted field.");
      field = ""; quoted = true;
    } else if (char === ",") { row.push(field); field = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[index + 1] === "\n") index++;
      row.push(field);
      if (row.some((cell) => cell.trim())) rows.push(row);
      row = []; field = "";
    } else field += char;
  }
  if (quoted) throw new Error("Invalid CSV: a quoted field was not closed.");
  row.push(field);
  if (row.some((cell) => cell.trim())) rows.push(row);
  return rows;
}

// Manual fallback for leads you collected by hand (e.g. browsing Google Maps yourself) -
// matches the plan's "search Google Maps by hand, collect publicly listed emails" step.
export async function importLeadsCsv(csv: unknown) {
  if (typeof csv !== "string" || !csv.trim()) throw new Error("Paste or upload a CSV before importing.");
  if (csv.length > 1_000_000) throw new Error("CSV is too large; maximum size is 1 MB.");

  const rows = parseCsv(csv);
  if (rows.length < 2) throw new Error("CSV must include a header row and at least one lead.");
  if (rows.length - 1 > MAX_CSV_ROWS) throw new Error(`Import up to ${MAX_CSV_ROWS} CSV rows at a time.`);

  const headers = rows[0].map((header, index) => (index === 0 ? header.replace(/^﻿/, "") : header).trim().toLowerCase());
  if (new Set(headers).size !== headers.length) throw new Error("CSV contains duplicate column names.");
  const required = ["name", "website", "email", "phone", "city", "niche"];
  const missing = required.filter((header) => !headers.includes(header));
  if (missing.length) throw new Error(`CSV is missing required columns: ${missing.join(", ")}.`);

  const column = Object.fromEntries(headers.map((header, index) => [header, index]));
  const leads: LeadRecord[] = rows.slice(1).map((cells, index) => {
    if (cells.length !== headers.length) throw new Error(`CSV row ${index + 2} has ${cells.length} cells; expected ${headers.length}.`);
    const value = (name: string) => cells[column[name]]?.trim() || null;
    const name = value("name");
    if (!name) throw new Error(`CSV row ${index + 2} is missing a name.`);
    return {
      placeId: null, name, website: value("website"), email: value("email"), phone: value("phone"),
      city: value("city") || "", niche: value("niche") || "", address: headers.includes("address") ? value("address") : null,
    };
  });
  return insertLeads(leads);
}
