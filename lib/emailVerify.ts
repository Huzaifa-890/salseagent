import { resolveMx } from "dns/promises";

// Free, no API key - a DNS MX lookup. Doesn't prove a specific mailbox exists, but catches the
// common case an email-shape regex can't: a typo'd or dead domain that can't receive mail at
// all, before it ever gets a send attempt and a bounce. Best-effort - a transient DNS hiccup
// reads the same as "no mail server", so this is a quality signal to show, not a hard gate that
// deletes the email.
export async function emailDomainAcceptsMail(email: string): Promise<boolean> {
  const domain = email.split("@")[1]?.trim();
  if (!domain) return false;
  try {
    const records = await Promise.race([
      resolveMx(domain),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("MX lookup timed out")), 4000)),
    ]);
    return Array.isArray(records) && records.length > 0;
  } catch {
    return false;
  }
}
