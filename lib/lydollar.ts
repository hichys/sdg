import { tripoliDateKey, tripoliLabel } from "@/lib/time";

const RATE_PATTERN = /الدولار\s*=\s*([\d.]+)/;

export type LydollarPost = {
  rate: number;
  postedAt: string;
  postedAtLabel: string;
  updatedToday: boolean;
};

function stripHtml(fragment: string): string {
  return fragment
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, num: string) =>
      String.fromCodePoint(Number(num)),
    );
}

function timeAfter(html: string, from: number): string | null {
  const nextPost = html.indexOf("tgme_widget_message_text", from);
  const end = nextPost === -1 ? Math.min(html.length, from + 20000) : nextPost;
  const slice = html.slice(from, end);
  const time = slice.match(/<time\b[^>]*\bdatetime="([^"]+)"/i);
  return time?.[1] ?? null;
}

/**
 * Walk channel HTML in document order and keep the last post that contains
 * الدولار=<number>. t.me/s lists older posts first, so the last match is newest.
 */
export function parseLydollarHtml(
  html: string,
  now = new Date(),
): LydollarPost | null {
  const today = tripoliDateKey(now);
  const textBlock =
    /<div[^>]*class="[^"]*\btgme_widget_message_text\b[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
  let found: LydollarPost | null = null;

  for (const match of html.matchAll(textBlock)) {
    const plain = stripHtml(match[1] ?? "");
    const rateMatch = plain.match(RATE_PATTERN);
    if (!rateMatch?.[1]) continue;

    const rate = Number(rateMatch[1]);
    if (!Number.isFinite(rate) || rate <= 0) continue;

    const postedAt = timeAfter(html, match.index + match[0].length);
    if (!postedAt) continue;

    const posted = new Date(postedAt);
    if (Number.isNaN(posted.getTime())) continue;

    found = {
      rate,
      postedAt: posted.toISOString(),
      postedAtLabel: tripoliLabel(posted),
      updatedToday: tripoliDateKey(posted) === today,
    };
  }

  return found;
}
