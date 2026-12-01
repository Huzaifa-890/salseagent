import { randomUUID } from "crypto";
import { q, run } from "./db";

// Curated, not random - a handful of tasteful accent palettes to cycle through so mockups for
// different leads don't all look identical, without needing an actual design/AI image call
// (none is configured in this project; everything here is a deterministic template).
const ACCENTS = [
  { accent: "#b4521f", accentDark: "#5f2a0d", accentSoft: "#f3d9c4", ink: "#241a10" },
  { accent: "#1f6f5c", accentDark: "#0f3e32", accentSoft: "#cfeadf", ink: "#102420" },
  { accent: "#2d4ea8", accentDark: "#182a5c", accentSoft: "#d6e0f7", ink: "#141d33" },
  { accent: "#9a2d6b", accentDark: "#54173b", accentSoft: "#f2d7e7", ink: "#271320" },
  { accent: "#8a6d1f", accentDark: "#4a3a10", accentSoft: "#eee0bd", ink: "#241e10" },
];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function esc(s: string) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

function titleCase(s: string) {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

// One consistent hand-drawn line-icon set (24x24, single stroke weight) - no emoji anywhere.
const ICON = {
  pin: `<path d="M12 21s7-7.4 7-12a7 7 0 1 0-14 0c0 4.6 7 12 7 12Z"/><circle cx="12" cy="9" r="2.3"/>`,
  bolt: `<path d="M13 2 4.5 14h6l-1 8 9-12h-6l1-8Z"/>`,
  mail: `<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="m3.5 7 8.5 6 8.5-6"/>`,
  phone: `<path d="M6.6 10.8a15.6 15.6 0 0 0 6.6 6.6l2.1-2.1a1.3 1.3 0 0 1 1.3-.3 11 11 0 0 0 3.3.6c.8 0 1.4.6 1.4 1.3v3.1c0 .7-.6 1.3-1.4 1.3C10.9 21.3 2.9 13.3 2.9 4.4c0-.7.6-1.3 1.3-1.3h3.1c.7 0 1.3.6 1.3 1.4.1 1.1.3 2.2.6 3.3.1.5 0 1-.3 1.3Z"/>`,
  star: `<path d="M12 2.7 14.7 8.7 21 9.4 16.3 13.8 17.6 20.2 12 16.9 6.4 20.2 7.7 13.8 3 9.4 9.3 8.7 12 2.7Z"/>`,
  shield: `<path d="M12 3 5 5.8v5.6c0 5 3.4 7.7 7 8.8 3.6-1.1 7-3.8 7-8.8V5.8L12 3Z"/><path d="m9 12 2 2 4-4.5"/>`,
  image: `<rect x="3" y="4.5" width="18" height="15" rx="2"/><circle cx="8.3" cy="9.3" r="1.5"/><path d="m3.6 16.8 4.7-4.7 3 3 3.8-4.2 5.3 5.3"/>`,
  check: `<path d="M5 12.6 9.6 17 19 7"/>`,
} as const;

function icon(name: keyof typeof ICON, size = 20) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICON[name]}</svg>`;
}
function iconFilled(name: keyof typeof ICON, size = 14) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor">${ICON[name]}</svg>`;
}

const SERVICES: { icon: keyof typeof ICON; title: string; body: (ctx: { city: string; niche: string; phone: string | null }) => string }[] = [
  { icon: "pin", title: "Easy to find", body: (c) => `Clear info on what you do${c.city ? ` and where to find you in ${c.city}` : ""}, right up top.` },
  { icon: "bolt", title: "Fast & mobile-first", body: () => "Built to load quickly on the phone most customers are searching from." },
  { icon: "mail", title: "One-tap contact", body: (c) => `A contact form${c.phone ? " and click-to-call button" : ""} so enquiries never go missing.` },
  { icon: "star", title: "Social proof", body: () => "A reviews section that puts your best feedback front and centre." },
  { icon: "image", title: "A real gallery", body: () => "Show the work, not just tell people about it." },
  { icon: "shield", title: "Secure & maintained", body: () => "HTTPS, kept up to date, backed by ongoing support." },
];

// A full, self-contained one-page landing concept - nav, two-column hero with a browser-frame
// illustration (not a fake photo - an honest sketch of the page structure itself), a services
// list, a testimonial, a work-sample gallery (dashed placeholders, since no real photos exist
// to use), and a closing CTA. Hand-drawn icons throughout, a real type pairing instead of the
// system sans, and the browser's own surfaces (selection, scrollbar, focus ring) themed to
// match - no AI image generation is wired into this project, so this is built from shapes and
// type, not photography. Clearly labelled as a concept, not the business's real site.
export function buildMockupHtml(lead: { name: string; niche?: string | null; city?: string | null; phone?: string | null; email?: string | null }) {
  const p = ACCENTS[hash(lead.name) % ACCENTS.length];
  const niche = titleCase((lead.niche || "local business").trim());
  const nicheLower = niche.toLowerCase();
  const name = esc(lead.name);
  const city = esc(lead.city || "");
  const phone = lead.phone ? esc(lead.phone) : null;
  const email = lead.email ? esc(lead.email) : null;
  const company = esc(process.env.COMPANY || "us");
  const initials = esc(lead.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?");
  const stars = Array.from({ length: 5 }, () => iconFilled("star", 15)).join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name} - homepage concept</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Sora:wght@600;700;800&family=Hanken+Grotesk:wght@400;500;600&display=swap" rel="stylesheet">
<style>
  :root {
    --accent: ${p.accent}; --accent-dark: ${p.accentDark}; --accent-soft: ${p.accentSoft};
    --ink: ${p.ink}; --ink-muted: color-mix(in srgb, var(--ink) 58%, transparent);
    --paper: #fffdfa; --line: color-mix(in srgb, var(--ink) 10%, transparent);
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html { scroll-behavior: smooth; }
  body { font-family: "Hanken Grotesk", -apple-system, sans-serif; color: var(--ink); background: var(--paper); line-height: 1.6; -webkit-font-smoothing: antialiased; }
  h1, h2, .wordmark { font-family: "Sora", -apple-system, sans-serif; }
  ::selection { background: var(--accent-soft); color: var(--accent-dark); }
  ::-webkit-scrollbar { width: 11px; }
  ::-webkit-scrollbar-thumb { background: var(--accent-soft); border-radius: 6px; }
  ::-webkit-scrollbar-track { background: var(--paper); }
  a, button { font: inherit; }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; border-radius: 4px; }

  .notice { background: var(--ink); color: color-mix(in srgb, var(--paper) 88%, transparent); text-align: center; font-size: 12.5px; padding: 8px 16px; }
  .notice b { color: var(--accent-soft); font-weight: 600; }
  .wrap { max-width: 1140px; margin: 0 auto; padding: 0 6vw; }

  nav { display: flex; align-items: center; justify-content: space-between; padding: 22px 6vw; }
  .brand { display: flex; align-items: center; gap: 10px; }
  .mark { width: 34px; height: 34px; border-radius: 9px; background: var(--accent); color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 13px; font-family: "Sora", sans-serif; flex-shrink: 0; }
  .wordmark { font-weight: 700; font-size: 18px; color: var(--accent-dark); }
  .navlinks { display: none; gap: 30px; font-size: 14px; font-weight: 500; color: var(--ink-muted); }
  .nav-cta { background: var(--accent-dark); color: #fff; border: none; padding: 10px 18px; border-radius: 8px; font-weight: 600; font-size: 13.5px; cursor: pointer; display: inline-flex; align-items: center; gap: 7px; }
  @media (min-width: 780px) { .navlinks { display: flex; } }

  .hero { padding: 40px 6vw 72px; }
  .hero-grid { display: grid; grid-template-columns: 1fr; gap: 44px; align-items: center; }
  @media (min-width: 900px) { .hero-grid { grid-template-columns: 1.05fr 0.95fr; } }
  .hero h1 { font-size: clamp(30px, 4.4vw, 46px); color: var(--accent-dark); font-weight: 800; letter-spacing: -0.01em; line-height: 1.12; margin-bottom: 18px; }
  .hero-lede { font-size: 17px; color: var(--ink-muted); max-width: 46ch; margin-bottom: 28px; }
  .hero-ctas { display: flex; gap: 12px; flex-wrap: wrap; margin-bottom: 22px; }
  .btn { display: inline-flex; align-items: center; gap: 8px; padding: 13px 24px; border-radius: 9px; font-weight: 600; font-size: 14.5px; text-decoration: none; border: none; cursor: pointer; white-space: nowrap; }
  .btn-primary { background: var(--accent); color: #fff; }
  .btn-ghost { background: transparent; color: var(--accent-dark); border: 1.5px solid var(--line); }
  .trust-line { display: flex; align-items: center; gap: 10px; color: var(--ink-muted); font-size: 13.5px; }
  .trust-line .stars { color: #e3a830; display: flex; gap: 2px; }

  /* The illustrated half: a sketch of the page itself, not a stand-in photo. */
  .frame { background: var(--paper); border: 1px solid var(--line); border-radius: 16px; box-shadow: 0 18px 46px -18px color-mix(in srgb, var(--accent-dark) 45%, transparent); overflow: hidden; }
  .frame-bar { display: flex; align-items: center; gap: 8px; padding: 11px 14px; border-bottom: 1px solid var(--line); background: color-mix(in srgb, var(--accent-soft) 35%, var(--paper)); }
  .frame-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--line); }
  .frame-url { margin-left: 8px; height: 16px; flex: 1; max-width: 220px; border-radius: 5px; background: #fff; border: 1px solid var(--line); }
  .frame-body { padding: 22px; }
  .frame-nav { display: flex; align-items: center; justify-content: space-between; margin-bottom: 22px; }
  .frame-nav-brand { width: 60px; height: 10px; border-radius: 4px; background: var(--accent); }
  .frame-nav-links { display: flex; gap: 10px; }
  .frame-nav-links span { width: 24px; height: 7px; border-radius: 3px; background: var(--line); }
  .frame-bar-chip { height: 18px; width: 52px; border-radius: 999px; background: var(--accent-dark); }
  .frame-title { height: 15px; width: 78%; border-radius: 4px; background: var(--ink); opacity: .85; margin-bottom: 10px; }
  .frame-title.short { width: 52%; }
  .frame-sub { height: 9px; width: 60%; border-radius: 4px; background: var(--line); margin-bottom: 20px; }
  .frame-btn { display: inline-block; height: 28px; width: 110px; border-radius: 7px; background: var(--accent); margin-bottom: 22px; }
  .frame-photo { border: 1.5px dashed color-mix(in srgb, var(--accent) 55%, var(--line)); border-radius: 10px; background: color-mix(in srgb, var(--accent-soft) 45%, var(--paper)); padding: 26px 14px; display: flex; flex-direction: column; align-items: center; gap: 8px; color: var(--accent-dark); }
  .frame-photo span { font-size: 11.5px; font-weight: 600; opacity: .8; }

  section.section { padding: 64px 6vw; }
  .section-head { max-width: 640px; margin: 0 0 40px; }
  .section-head h2 { font-size: clamp(24px, 3.2vw, 32px); font-weight: 800; color: var(--ink); margin-bottom: 10px; }
  .section-head p { color: var(--ink-muted); font-size: 15px; }
  .section-head.center { margin-inline: auto; text-align: center; }

  .services { display: grid; grid-template-columns: 1fr; gap: 28px 40px; }
  @media (min-width: 680px) { .services { grid-template-columns: 1fr 1fr; } }
  .service { display: flex; gap: 14px; align-items: flex-start; }
  .service .ic { width: 38px; height: 38px; border-radius: 10px; background: var(--accent-soft); color: var(--accent-dark); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .service h3 { font-size: 15.5px; font-weight: 700; margin-bottom: 4px; color: var(--ink); }
  .service p { font-size: 13.8px; color: var(--ink-muted); }

  .quote-panel { background: var(--accent-dark); border-radius: 20px; padding: 46px 6vw; color: #fff; }
  .quote-inner { max-width: 680px; margin: 0 auto; text-align: center; }
  .quote-inner .stars { color: #f0c04a; display: flex; justify-content: center; gap: 3px; margin-bottom: 18px; }
  .quote-inner blockquote { font-family: "Sora", sans-serif; font-size: clamp(18px, 2.3vw, 23px); font-weight: 600; line-height: 1.45; margin-bottom: 22px; }
  .reviewer { display: flex; align-items: center; justify-content: center; gap: 10px; }
  .reviewer .avatar { width: 34px; height: 34px; border-radius: 50%; background: rgba(255,255,255,.14); display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 700; }
  .reviewer .who { text-align: left; font-size: 12.5px; opacity: .78; }
  .sample-flag { display: block; margin-top: 18px; font-size: 11.5px; opacity: .78; }

  .gallery { display: grid; grid-template-columns: repeat(4, 1fr); grid-auto-rows: 120px; gap: 14px; }
  .tile { border: 1.5px dashed color-mix(in srgb, var(--accent) 50%, var(--line)); border-radius: 12px; background: color-mix(in srgb, var(--accent-soft) 30%, var(--paper)); color: var(--accent-dark); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; font-size: 11.5px; font-weight: 600; text-align: center; }
  .tile.big { grid-column: span 2; grid-row: span 2; }
  @media (max-width: 640px) { .gallery { grid-template-columns: repeat(2, 1fr); } .tile.big { grid-column: span 2; grid-row: span 1; } }

  .cta-panel { background: var(--accent); border-radius: 22px; padding: 50px 6vw; text-align: center; color: #fff; }
  .cta-panel h2 { font-family: "Sora", sans-serif; font-size: clamp(22px, 3vw, 30px); font-weight: 800; margin-bottom: 10px; }
  .cta-panel p { opacity: .92; margin-bottom: 24px; font-size: 14.5px; max-width: 46ch; margin-inline: auto; }
  .cta-ctas { display: flex; gap: 12px; justify-content: center; flex-wrap: wrap; }
  .cta-ctas .btn { background: #fff; color: var(--accent-dark); }

  footer { text-align: center; padding: 30px 6vw 34px; font-size: 12px; color: var(--ink-muted); }
  footer .fine { margin-top: 6px; opacity: .75; }
</style>
</head>
<body>
  <div class="notice">Concept mockup only - <b>not ${name}'s real website</b>. Put together by ${company} to show what's possible.</div>

  <nav>
    <div class="brand"><span class="mark">${initials}</span><span class="wordmark">${name}</span></div>
    <div class="navlinks"><span>Services</span><span>Reviews</span><span>Gallery</span><span>Contact</span></div>
    <button class="nav-cta" type="button">${icon("phone", 15)}${phone ? "Call Now" : "Get in Touch"}</button>
  </nav>

  <section class="hero">
    <div class="wrap hero-grid">
      <div>
        <h1>A homepage that actually earns the click</h1>
        <p class="hero-lede">A fast, mobile-friendly site for ${name} so people searching "${nicheLower}${city ? " " + city : ""}" find you first, trust you instantly, and get in touch in one tap.</p>
        <div class="hero-ctas">
          <a class="btn btn-primary" href="#contact">${icon("bolt", 16)}Get a Free Quote</a>
          <a class="btn btn-ghost" href="#services">See What's Included</a>
        </div>
        <div class="trust-line"><span class="stars">${Array.from({ length: 5 }, () => iconFilled("star", 13)).join("")}</span>Built for local ${nicheLower}${city ? ` businesses in ${city}` : " businesses"}</div>
      </div>
      <div class="frame" aria-hidden="true">
        <div class="frame-bar"><span class="frame-dot"></span><span class="frame-dot"></span><span class="frame-dot"></span><span class="frame-url"></span></div>
        <div class="frame-body">
          <div class="frame-nav"><span class="frame-nav-brand"></span><div class="frame-nav-links"><span></span><span></span><span></span></div><span class="frame-bar-chip"></span></div>
          <div class="frame-title"></div>
          <div class="frame-title short"></div>
          <div class="frame-sub"></div>
          <span class="frame-btn"></span>
          <div class="frame-photo">${icon("image", 22)}<span>Your homepage photo goes here</span></div>
        </div>
      </div>
    </div>
  </section>

  <section class="section" id="services">
    <div class="wrap">
      <div class="section-head">
        <h2>Everything a ${nicheLower} needs online</h2>
        <p>No bloated template - just the pages and features that actually bring in enquiries.</p>
      </div>
      <div class="services">
        ${SERVICES.map((s) => `<div class="service"><div class="ic">${icon(s.icon, 18)}</div><div><h3>${esc(s.title)}</h3><p>${esc(s.body({ city, niche: nicheLower, phone }))}</p></div></div>`).join("\n        ")}
      </div>
    </div>
  </section>

  <section class="section">
    <div class="wrap">
      <div class="quote-panel">
        <div class="quote-inner">
          <div class="stars">${stars}</div>
          <blockquote>"This is the kind of first impression that turns a search result into a booked customer."</blockquote>
          <div class="reviewer">
            <span class="avatar">JD</span>
            <span class="who">Sample review placeholder<br>swap in a real one of yours</span>
          </div>
          <span class="sample-flag">Illustrative only - not an actual review of ${name}</span>
        </div>
      </div>
    </div>
  </section>

  <section class="section">
    <div class="wrap">
      <div class="section-head">
        <h2>A gallery that sells the result</h2>
        <p>Swap these placeholders for real photos of ${name}'s work - usually the single highest-converting section on a trade or service site.</p>
      </div>
      <div class="gallery">
        <div class="tile big">${icon("image", 22)}Add a work photo</div>
        <div class="tile">${icon("image", 18)}Add a photo</div>
        <div class="tile">${icon("image", 18)}Add a photo</div>
        <div class="tile">${icon("image", 18)}Add a photo</div>
        <div class="tile">${icon("image", 18)}Add a photo</div>
      </div>
    </div>
  </section>

  <section class="section" id="contact">
    <div class="wrap">
      <div class="cta-panel">
        <h2>Like the direction?</h2>
        <p>This is just a quick concept - happy to tailor the copy, colours and sections and talk through the details.</p>
        <div class="cta-ctas">
          ${phone ? `<a class="btn" href="tel:${phone.replace(/[^+\d]/g, "")}">${icon("phone", 16)}Call ${phone}</a>` : ""}
          ${email ? `<a class="btn" href="mailto:${email}">${icon("mail", 16)}Email ${email}</a>` : ""}
        </div>
      </div>
    </div>
  </section>

  <footer>
    Sample concept for ${name}${city ? `, ${city}` : ""} - built as a one-off idea, not a live or hosted site.
    <div class="fine">Prepared by ${company}.</div>
  </footer>
</body>
</html>`;
}

export async function generateMockup(id: number) {
  const [lead] = await q("SELECT * FROM leads WHERE id=?", [id]);
  if (!lead) throw new Error("Lead not found");
  const html = buildMockupHtml(lead);
  const token = randomUUID();
  // thum.io (already used elsewhere in this app for live website screenshots) needs a public
  // URL to screenshot, so an actual image is only possible once APP_URL is set - otherwise the
  // live HTML preview link still works, it's just not downloadable as a flat image.
  const base = process.env.APP_URL?.trim().replace(/\/$/, "");
  const previewUrl = base ? `${base}/api/mockup/${token}` : null;
  const image = previewUrl ? `https://image.thum.io/get/width/1400/noanimate/${previewUrl}` : null;
  await run("UPDATE leads SET mockup_html=?, mockup_token=?, mockup_image=? WHERE id=?", [html, token, image, id]);
  return { token, image };
}
