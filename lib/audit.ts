import { run } from "./db";
import { findSocialPresence, type SocialPresence } from "./social";
import { lookupAbn } from "./abn";
// Email MX verification lives in ./emailVerify (emailDomainAcceptsMail) - disabled below, not
// imported, so no DNS lookup happens per audit until it's turned back on.

type Problem = { issue: string; impact: string; fix: string };
export type AuditResult = { summary: string; problems: Problem[]; best_service: string; hook: string; tech: any; screenshot: string | null };

// Free, no-key screenshot proxy (thum.io) - gives the sales side a real "here's your homepage"
// visual to put next to the issues list instead of a dry bullet list. Best-effort: if the
// service is slow/down the <img> just fails to load; nothing else in the audit depends on it.
function screenshotUrl(website?: string | null) {
  return website ? `https://image.thum.io/get/width/1000/noanimate/${website}` : null;
}

// Pulls the business's own linked Facebook/Instagram page off its homepage HTML. Only looks
// inside real <a href> links - not anywhere the domain string appears - because tracking
// pixels (Meta Pixel's <img src="facebook.com/tr?...">, embedded in almost every WordPress
// site) live in <img>/<script> src attributes, not <a> tags, and were getting matched as if
// they were the business's real Facebook page.
function firstSocialLink(html: string, domain: string): string | null {
  const re = new RegExp(`<a\\b[^>]*\\bhref=["'](https?:\\/\\/(?:www\\.)?${domain}\\/[A-Za-z0-9_.\\-\\/]+)["']`, "gi");
  for (const m of html.matchAll(re)) {
    const url = m[1];
    if (!/\/(tr|plugins|dialog|sharer|login|share)(\/|\?|$)/i.test(url)) return url.replace(/\/$/, "");
  }
  return null;
}

// Most small-business sites keep their actual contact form on a dedicated /contact page, not
// the homepage - checking only the homepage and reporting "no contact form on the site" was a
// false positive on nearly every WordPress/Elementor site built this way. This follows the same
// "try the obvious contact page" approach already used for email discovery (see getEmail in
// lib/leads.ts), and also recognizes the common embedded-form widgets that don't use a literal
// <form> tag.
const FORM_SIGNS = /<form\b|gform_wrapper|wpcf7-form|hs-form|freshwidget|typeform|calendly-inline|ff-el-form|elementor-form/i;
async function hasContactForm(website: string, homepageHtml: string): Promise<boolean> {
  if (FORM_SIGNS.test(homepageHtml)) return true;
  const contactLink = /<a\b[^>]*\bhref=["']([^"']*contact[^"']*)["']/i.exec(homepageHtml)?.[1];
  const base = website.replace(/\/$/, "");
  const candidates = [contactLink, `${base}/contact`, `${base}/contact-us`].filter((v, i, arr): v is string => !!v && arr.indexOf(v) === i);
  for (const link of candidates.slice(0, 2)) {
    try {
      const url = /^https?:\/\//i.test(link) ? link : new URL(link, base + "/").toString();
      const res = await fetch(url, { signal: AbortSignal.timeout(5000), headers: { "User-Agent": "Mozilla/5.0" } });
      if (FORM_SIGNS.test(await res.text())) return true;
    } catch {}
  }
  return false;
}

export async function buildAudit(name: string, website?: string | null, city?: string | null): Promise<AuditResult> {
  const tech: any = { url: website };
  let social: SocialPresence | null = null;
  if (!website) {
    tech.note = "No website at all";
    // No site to read a "find us on" link from - look the business up on Facebook/Instagram
    // instead, so a lead with no website still gets a real email when one's public, and the
    // pitch can be framed around the online presence they do have.
    social = await findSocialPresence(name, city || "");
    tech.social = { facebook: social.facebook, instagram: social.instagram, grade: social.grade };
    if (social.email) tech.social_email = social.email;
  } else try {
    const t = Date.now();
    const r = await fetch(website, { signal: AbortSignal.timeout(15000), headers: { "User-Agent": "Mozilla/5.0" } });
    const h = await r.text(), lc = h.toLowerCase();
    const currentYear = new Date().getFullYear();
    // Inlined JS/CSS libraries (animate.css, js-cookie, etc.) carry their own MIT-license
    // "Copyright YYYY Author" comments - those were getting picked up as if they were the
    // business's own footer copyright. Checks that should only read what a visitor actually
    // sees use this with script/style blocks stripped out; checks that specifically need to
    // find code (analytics/pixel/chatbot snippets) still use the full, unstripped html.
    const visible = h.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");
    // "No analytics" used to mean "no Google Analytics specifically" - a site with only a
    // Facebook Pixel (very common on small-business sites that run FB/IG ads) got told it had
    // no tracking at all, which is false. Any of these counts.
    const fbPixel = /fbq\(/.test(lc);
    const hasAnalytics = /gtag\(|googletagmanager|google-analytics|plausible\.io|matomo|hotjar|clarity\.ms/.test(lc) || fbPixel;
    const social = { facebook: firstSocialLink(visible, "facebook\\.com"), instagram: firstSocialLink(visible, "instagram\\.com") };
    // Takes the latest year near "copyright"/"©", not just the first number - a common
    // "© 2020-2026" range was otherwise read as "2020" and wrongly called stale.
    const copyrightYears = [...visible.matchAll(/(?:©|&copy;|copyright)[^\d]{0,25}((?:\d{4}[^\d]{1,3}){1,2}\d{0,4})/gi)]
      .flatMap((m) => (m[1].match(/\d{4}/g) || []).map(Number));
    const copyrightYear = copyrightYears.length ? Math.max(...copyrightYears) : null;
    const hasForm = await hasContactForm(website, h);
    Object.assign(tech, {
      load_seconds: (Date.now() - t) / 1000, https: r.url.startsWith("https"), size_kb: Math.round(h.length / 1024),
      title: /<title>([^<]*)/i.exec(h)?.[1]?.trim() || null,
      meta_description: /name=["']description/i.test(h), h1_count: (visible.match(/<h1/gi) || []).length,
      mobile_viewport: /name=["']viewport/i.test(h), has_form: hasForm,
      has_whatsapp: /wa\.me|whatsapp/.test(lc), analytics: hasAnalytics,
      fb_pixel: fbPixel, chatbot: /tawk\.to|intercom|drift|crisp\.chat|tidio|livechat/.test(lc),
      imgs_no_alt: (visible.match(/<img(?![^>]*alt=)/gi) || []).length,
      favicon: /rel=["'](?:shortcut )?icon["']/i.test(h),
      social_links: !!(social.facebook || social.instagram) || /linkedin\.com\/company/i.test(visible),
      social,
      placeholder_text: /lorem ipsum/i.test(visible.toLowerCase()),
      copyright_year: copyrightYear,
      stale_copyright: copyrightYear ? copyrightYear < currentYear - 1 : false,
    });
  } catch (e: any) { tech.error = String(e.message).slice(0, 100); }

  const problems: Problem[] = [];
  if (!website) {
    const foundOn = [social?.facebook ? "Facebook" : null, social?.instagram ? "Instagram" : null].filter(Boolean) as string[];
    problems.push(foundOn.length
      ? {
          issue: "No business website was found.",
          impact: `Customers who find the ${foundOn.join(" and ")} page have no central place with full details, so enquiries can get lost in social comments/DMs.`,
          fix: `Build a branded website that matches the look of the ${foundOn.join(" and ")} page, so every channel sends the same consistent message.`,
        }
      : {
          issue: "No website and no Facebook/Instagram presence was found either.",
          impact: "Right now there's nowhere online for a potential customer to find or vet the business before reaching out.",
          fix: "Set up a simple branded website plus Facebook/Instagram profiles so the business has a real, consistent online presence.",
        });
  } else if (tech.error) {
    problems.push({
      issue: "The website didn't respond when we checked it just now.",
      impact: "If visitors hit the same issue, they likely give up and go to a competitor - worth confirming the site loads reliably.",
      fix: "Happy to take a closer look and share some practical options either way.",
    });
  } else {
    if (!tech.https) problems.push({ issue: "The site is not served over HTTPS.", impact: "Browsers flag it as \"Not secure\", which erodes trust before they even read the page.", fix: "Install a TLS certificate and force HTTPS." });
    if (!tech.title) problems.push({ issue: "No page title was found.", impact: "Google and the browser tab show little to no context for the page.", fix: "Add a clear, specific page title." });
    if (!tech.meta_description) problems.push({ issue: "No meta description was found.", impact: "Google writes its own (often unhelpful) summary in search results instead.", fix: "Write a one-line description that sells the business in the search result." });
    if (tech.h1_count === 0) problems.push({ issue: "No main heading (H1) on the page.", impact: "Visitors and search engines can't quickly tell what the page is about.", fix: "Add one clear heading stating what the business does." });
    if (!tech.mobile_viewport) problems.push({ issue: "The site isn't set up for mobile screens.", impact: "Most local searches happen on a phone - a broken mobile layout loses those visitors immediately.", fix: "Add responsive, mobile-first styling." });
    if (!tech.has_form) problems.push({ issue: "No contact form on the site.", impact: "Visitors who don't want to call have no easy way to reach out.", fix: "Add a short contact form." });
    if (tech.load_seconds > 3) problems.push({ issue: `The homepage took about ${tech.load_seconds.toFixed(1)}s to load.`, impact: "Slow sites lose a large share of visitors before the page even finishes loading.", fix: "Compress images and cut unused scripts to get load time under 2-3 seconds." });
    if (!tech.analytics) problems.push({ issue: "No analytics tracking detected.", impact: "There's no way to see how many visitors the site gets or where they come from.", fix: "Add a free analytics tool so traffic and enquiries can be tracked." });
    if (tech.imgs_no_alt > 0) problems.push({ issue: `${tech.imgs_no_alt} image(s) are missing alt text.`, impact: "Those images are invisible to screen readers and to Google Images.", fix: "Add short, descriptive alt text to each image." });
    // Common, non-technical findings - the kind a business owner can see for themselves and
    // immediately agree is worth fixing, not just a developer-facing metric.
    if (tech.stale_copyright) problems.push({ issue: `The footer still shows a ${tech.copyright_year} copyright date.`, impact: "A visibly outdated date is the fastest way for a visitor to assume the business itself is inactive or closed.", fix: "Update the footer to the current year (or drop the year entirely)." });
    if (!tech.favicon) problems.push({ issue: "The site has no favicon (browser tab icon).", impact: "Every open tab just shows a blank page icon - it reads as unfinished, especially next to competitors' tabs.", fix: "Add a small branded icon file." });
    if (!tech.social_links) problems.push({ issue: "No links to Facebook, Instagram or LinkedIn.", impact: "Visitors who want quick social proof or recent activity have nowhere to click through to.", fix: "Add icon links to the business's active social profiles." });
    if (tech.placeholder_text) problems.push({ issue: "The page still contains placeholder (\"lorem ipsum\") text.", impact: "Real visitors are reading filler text where real content should be - an immediate sign the site was never finished.", fix: "Replace the placeholder text with real copy about the business." });
  }

  const websiteIssues = problems.some((p) => /website|HTTPS|title|H1|mobile|load/i.test(p.issue));
  const best_service = !website ? "branding" : websiteIssues ? "website" : problems.length ? "marketing" : "automation";
  const summary = problems.length
    ? `A quick automated check of ${name} found ${problems.length} item${problems.length === 1 ? "" : "s"} worth fixing.`
    : `A quick automated check found no obvious technical issues for ${name} - worth a manual look for business/conversion opportunities.`;
  const socialFoundOn = [social?.facebook ? "Facebook" : null, social?.instagram ? "Instagram" : null].filter(Boolean) as string[];
  const hook = !website
    ? socialFoundOn.length
      ? `I noticed ${name} doesn't have a website, but found the business on ${socialFoundOn.join(" and ")}.`
      : `I noticed ${name} doesn't have a website or any social media I could find online.`
    : problems.length
    ? `I had a quick look at your website and noticed ${problems[0].issue.toLowerCase().replace(/\.$/, "")}.`
    : `I had a look at your website and wanted to share a couple of practical ideas.`;

  return { summary, problems, best_service, hook, tech, screenshot: tech.error ? null : screenshotUrl(website) };
}

export type Temperature = "hot" | "warm" | "cold" | null;
export type Classification = { temperature: Temperature; est_price: string; what_to_offer: string; sources: string };

// Deterministic Hot/Warm/Cold + price-range/offer/sources read off the same signals used
// everywhere else here - no manual research, so it's a heuristic approximation (how many real
// issues were found, whether there's a website at all, whether there's any way to reach them),
// not a judgment call on budget or how receptive the owner seems.
// Where the lead itself came from - derived from the id format rather than tracked
// separately, since OSM ids are always prefixed "osm:" and Google Place ids never are.
export function discoverySource(placeId?: string | null): string | null {
  if (!placeId) return null;
  return String(placeId).startsWith("osm:") ? "OpenStreetMap (Overpass)" : "Google Places";
}

export function classifyLead(
  l: { email?: string | null; phone?: string | null; website?: string | null },
  a: AuditResult,
  discoveredVia?: string | null
): Classification {
  const reachable = !!l.email || !!l.phone;
  const n = a.problems.length;
  const temperature: Temperature = !reachable ? null : !l.website || n >= 3 ? "hot" : n >= 1 ? "warm" : "cold";
  const est_price = !l.website
    ? "$300-600"
    : n >= 4 ? "$250-450 + $50/mo"
    : n >= 2 ? "$200-350 + $40/mo"
    : n >= 1 ? "$150-250 + $40/mo"
    : "$40/mo";
  const what_to_offer = !l.website
    ? "New branded website + Google Business/social setup"
    : a.best_service === "website"
    ? "Fix the issues found + WordPress/security update, then monthly maintenance"
    : n ? "Content/audit fixes + maintenance plan" : "Monthly website care plan";
  const sources = [discoveredVia, l.website, a.tech?.social?.facebook, a.tech?.social?.instagram].filter(Boolean).join(", ");
  return { temperature, est_price, what_to_offer, sources };
}

export async function auditLead(l: any) {
  const a = await buildAudit(l.name, l.website, l.city);
  const score = scoreLead(l, a.problems);
  // No website means no page to scrape for an email - if the social lookup found one and the
  // lead didn't already have one, this is the one place that email gets saved.
  const resolvedEmail = !l.email && a.tech?.social_email ? a.tech.social_email : null;
  const effectiveEmail = l.email || resolvedEmail;
  const c = classifyLead({ email: effectiveEmail, phone: l.phone, website: l.website }, a, discoverySource(l.place_id));
  // No email and no phone - there's no channel to reach them through at all, so this is a dead
  // end for the outreach pipeline rather than something "Audit pending" should keep retrying.
  const status = effectiveEmail || l.phone ? "audited" : "unreachable";

  // Email MX verification is disabled for now (turned off on request) - leaving the column and
  // helper in place so it's a one-line change to turn back on: `effectiveEmail ? await
  // emailDomainAcceptsMail(effectiveEmail) : null`.
  const emailVerified: boolean | null = null;
  const abnResult = await lookupAbn(l.name).catch(() => null);

  const sets = [
    "audit_json=?", "lead_score=?", "problems=?", "status=?", "temperature=?", "est_price=?", "what_to_offer=?", "sources=?",
    "email_verified=?", "abn=?", "abn_status=?", "abn_name=?", ...(resolvedEmail ? ["email=?"] : []),
  ];
  const args: any[] = [
    JSON.stringify(a), score, a.problems.map((p) => p.issue).join("; "), status, c.temperature, c.est_price, c.what_to_offer, c.sources,
    emailVerified === null ? null : emailVerified ? 1 : 0, abnResult?.abn ?? null, abnResult?.status ?? null, abnResult?.name ?? null,
    ...(resolvedEmail ? [resolvedEmail] : []), l.id,
  ];
  await run(`UPDATE leads SET ${sets.join(", ")} WHERE id=?`, args);
}

// Deterministic 1-10 score: no LLM call, just weighted signals already on hand.
// need: missing site / number of problems found. budget proxy: review count. reachability: a phone number too.
export function scoreLead(l: any, problems: Problem[]) {
  let score = 5;
  if (!l.website) score += 1;
  score += Math.min(3, problems.length);
  if (Number(l.reviews) >= 10) score += 1;
  if (l.phone) score += 1;
  return Math.max(1, Math.min(10, Math.round(score)));
}

export function reportMd(name: string, a: any) {
  return `# Quick Audit: ${name}\n\n${a.summary}\n\n## Key findings\n` +
    a.problems.map((p: any, i: number) => `\n### ${i + 1}. ${p.issue}\n- **Impact:** ${p.impact}\n- **Fix:** ${p.fix}\n`).join("");
}
