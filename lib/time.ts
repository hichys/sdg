const TRIPOLI = "Africa/Tripoli";

export function tripoliLabel(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TRIPOLI,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return `${pick("day")} ${pick("month")} ${pick("year")}, ${pick("hour")}:${pick("minute")}`;
}

/** YYYY-MM-DD in Africa/Tripoli, for "is this post from today?" */
export function tripoliDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TRIPOLI,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}
