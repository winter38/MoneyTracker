import type { RecurrencePeriod } from "@/types/models";

/** A YYYY-MM-DD date in the local time zone (not UTC - otherwise the day drifts). */
export function toISODate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

/** Parses YYYY-MM-DD into a local date (at noon, so a DST switch does not shift the day). */
export function fromISODate(iso: string): Date {
    const [year, month, day] = iso.split("-").map(Number);
    return new Date(year, (month ?? 1) - 1, day ?? 1, 12, 0, 0);
}

export function today(): string {
    return toISODate(new Date());
}

/** Yesterday's date - a shortcut button in the date picker. */
export function yesterday(): string {
    const date = new Date();
    date.setDate(date.getDate() - 1);
    return toISODate(date);
}

/** Saturday or Sunday. */
export function isWeekend(date: Date): boolean {
    const day = date.getDay();
    return day === 0 || day === 6;
}

/** A YYYY-MM month key - used for grouping in reports. */
export function monthKey(iso: string): string {
    return iso.slice(0, 7);
}

/** The first day of the month a date belongs to, honouring the billing period start day. */
export function startOfPeriod(iso: string, monthStartDay: number): string {
    const date = fromISODate(iso);
    if (date.getDate() < monthStartDay) {
        date.setMonth(date.getMonth() - 1);
    }
    date.setDate(monthStartDay);
    return toISODate(date);
}

/** The end of the billing period (inclusive). */
export function endOfPeriod(iso: string, monthStartDay: number): string {
    const start = fromISODate(startOfPeriod(iso, monthStartDay));
    start.setMonth(start.getMonth() + 1);
    start.setDate(start.getDate() - 1);
    return toISODate(start);
}

/**
 * The Monday of the week a date belongs to.
 *
 * The week runs Monday to Sunday everywhere in the app. The locale could decide it instead,
 * but then the same Saturday would fall in different weeks for two people looking at the same
 * backup, and the weekly total would quietly disagree with itself.
 */
export function startOfWeek(iso: string): string {
    const date = fromISODate(iso);
    // getDay() calls Sunday 0, so Sunday has to walk back six days rather than none.
    date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    return toISODate(date);
}

/** The Sunday closing the week a date belongs to. */
export function endOfWeek(iso: string): string {
    const date = fromISODate(startOfWeek(iso));
    date.setDate(date.getDate() + 6);
    return toISODate(date);
}

/** The 1st of January of the year a date belongs to. */
export function startOfYear(iso: string): string {
    return `${iso.slice(0, 4)}-01-01`;
}

/** The 31st of December of the year a date belongs to. */
export function endOfYear(iso: string): string {
    return `${iso.slice(0, 4)}-12-31`;
}

/** How many days a range covers, both ends counted. */
export function countDays(from: string, to: string): number {
    const start = fromISODate(from).getTime();
    const end = fromISODate(to).getTime();
    return Math.round((end - start) / 86_400_000) + 1;
}

/** Shifts a date forward by N periods. */
export function addPeriod(iso: string, period: RecurrencePeriod, interval: number): string {
    const date = fromISODate(iso);
    switch (period) {
        case "daily":
            date.setDate(date.getDate() + interval);
            break;
        case "weekdays":
        case "weekends": {
            // Step one day at a time until we land on the wanted kind of day (Mon-Fri or Sat-Sun).
            const wantsWeekend = period === "weekends";
            do {
                date.setDate(date.getDate() + 1);
            } while (isWeekend(date) !== wantsWeekend);
            break;
        }
        case "weekly":
            date.setDate(date.getDate() + interval * 7);
            break;
        case "monthly": {
            const targetDay = date.getDate();
            date.setDate(1);
            date.setMonth(date.getMonth() + interval);
            // If the target month has no such day (the 31st in February) - take its last day.
            const daysInTarget = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
            date.setDate(Math.min(targetDay, daysInTarget));
            break;
        }
        case "yearly":
            date.setFullYear(date.getFullYear() + interval);
            break;
    }
    return toISODate(date);
}

/** A human-readable date: "23 Aug 2026". */
export function formatDate(iso: string, locale: string): string {
    try {
        return fromISODate(iso).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
    } catch {
        return iso;
    }
}

/** A day heading in the transaction list: "Today", "Yesterday" or a date. */
export function formatDayHeading(iso: string, locale: string): string {
    const now = new Date();
    if (iso === toISODate(now)) {
        return "Today";
    }
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (iso === toISODate(yesterday)) {
        return "Yesterday";
    }
    try {
        return fromISODate(iso).toLocaleDateString(locale, { day: "numeric", month: "long", weekday: "short" });
    } catch {
        return iso;
    }
}

/** A month label for charts: "Aug 26". */
export function formatMonthLabel(key: string, locale: string): string {
    try {
        const [year, month] = key.split("-").map(Number);
        return new Date(year, month - 1, 1).toLocaleDateString(locale, { month: "short", year: "2-digit" });
    } catch {
        return key;
    }
}

/** Month keys from oldest to newest, including the empty months in between. */
export function monthRange(fromKey: string, toKey: string): string[] {
    const [fromYear, fromMonth] = fromKey.split("-").map(Number);
    const [toYear, toMonth] = toKey.split("-").map(Number);
    const result: string[] = [];
    const cursor = new Date(fromYear, fromMonth - 1, 1);
    const end = new Date(toYear, toMonth - 1, 1);
    while (cursor <= end) {
        result.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}`);
        cursor.setMonth(cursor.getMonth() + 1);
    }
    return result;
}
