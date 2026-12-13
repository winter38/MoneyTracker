import { defineStore } from "pinia";
import { computed, ref, watch } from "vue";

import {
    countDays,
    endOfPeriod,
    endOfWeek,
    endOfYear,
    formatDate,
    fromISODate,
    startOfPeriod,
    startOfWeek,
    startOfYear,
    today,
    toISODate,
} from "@/utils/date";
import { STORAGE_KEYS, loadState, saveState } from "@/utils/storage";
import type { PeriodMode } from "@/types/models";
import { useSettingsStore } from "@/stores/settings";

/**
 * The range every tab reports on - a day, a week, a billing month, a year, two dates of your
 * own, or the lot.
 *
 * A store rather than a composable: the range is picked once in the header and must survive
 * moving between Categories, Budget and Overview, the way any finance tracker does it.
 *
 * Whatever the mode, the rest of the app only ever reads `from` and `to`, two ISO dates. That
 * is what kept adding the other modes cheap: no view had to learn what a mode is.
 */

/** Wide enough to hold every record a person could enter, and cheaper than asking the data. */
const EARLIEST = "1970-01-01";
const LATEST = "2999-12-31";

interface StoredPeriod {
    mode: PeriodMode;
    from: string;
    to: string;
}

export const usePeriodStore = defineStore("period", () => {
    const settings = useSettingsStore();

    const stored = loadState<StoredPeriod>(STORAGE_KEYS.period, { mode: "month", from: today(), to: today() });

    /** The mode is a preference, so it survives a reload. */
    const mode = ref<PeriodMode>(stored.mode);

    /**
     * A day inside the period; the arrows move it.
     *
     * Deliberately not stored: paging back to March is navigation, not a setting, and opening
     * the app three weeks later to find it still showing March would be a bug, not a courtesy.
     */
    const anchor = ref(today());

    /** The two ends of the "range" mode. Stored, since typing them again is a chore. */
    const customFrom = ref(stored.from);
    const customTo = ref(stored.to);

    watch([mode, customFrom, customTo], () => {
        saveState(STORAGE_KEYS.period, { mode: mode.value, from: customFrom.value, to: customTo.value });
    });

    interface Span {
        from: string;
        to: string;
        label: string;
    }

    /**
     * What each mode covers and what it is called, worked out from the anchor.
     *
     * One table rather than three switches on the mode: the bounds and the wording of a period
     * belong together, and a mode added here cannot be forgotten in the other two - the record
     * has to name them all.
     */
    const spans: Record<PeriodMode, () => Span> = {
        all: () => ({ from: EARLIEST, to: LATEST, label: "All time" }),

        year: () => ({
            from: startOfYear(anchor.value),
            to: endOfYear(anchor.value),
            label: anchor.value.slice(0, 4),
        }),

        month: () => {
            const from = startOfPeriod(anchor.value, settings.monthStartDay);
            const text = fromISODate(from).toLocaleDateString(settings.locale, { month: "long", year: "numeric" });
            return {
                from,
                to: endOfPeriod(anchor.value, settings.monthStartDay),
                label: text.charAt(0).toUpperCase() + text.slice(1),
            };
        },

        week: () => {
            const from = startOfWeek(anchor.value);
            const to = endOfWeek(anchor.value);
            return { from, to, label: shortSpan(from, to) };
        },

        day: () => ({
            from: anchor.value,
            to: anchor.value,
            label: fromISODate(anchor.value).toLocaleDateString(settings.locale, { day: "numeric", month: "long" }),
        }),

        range: () => ({
            from: customFrom.value,
            to: customTo.value,
            label: `${formatDate(customFrom.value, settings.locale)} \u2013 ${formatDate(customTo.value, settings.locale)}`,
        }),
    };

    /** "7 - 13 Dec": both ends without the year, which the header has no room for. */
    function shortSpan(from: string, to: string): string {
        const short = { day: "numeric", month: "short" } as const;
        return `${fromISODate(from).toLocaleDateString(settings.locale, short)} \u2013 ${fromISODate(to).toLocaleDateString(settings.locale, short)}`;
    }

    const span = computed(() => spans[mode.value]());

    const from = computed(() => span.value.from);
    const to = computed(() => span.value.to);

    /** "December 2026", "7 - 13 Dec", "All time". */
    const label = computed(() => span.value.label);

    /** The number in the circle left of the label. Null for "all time", which has no count. */
    const days = computed(() => (mode.value === "all" ? null : countDays(from.value, to.value)));

    /** What the arrows step by - also the word in their labels. */
    const unit = computed(() => (mode.value === "range" || mode.value === "all" ? "" : mode.value));

    /** "All time" and a range of your own have nothing to page through. */
    const canShift = computed(() => unit.value !== "");

    /** Whether the period covers today - the header tints itself when it does not. */
    const isCurrent = computed(() => {
        const now = today();
        return from.value <= now && now <= to.value;
    });

    function shift(steps: number): void {
        const date = fromISODate(anchor.value);
        switch (mode.value) {
            case "year":
                date.setFullYear(date.getFullYear() + steps);
                break;
            case "month":
                // From the period's own first day, so stepping out of a short month and back
                // does not creep: 31 Jan + 1 would otherwise land in March.
                date.setTime(fromISODate(from.value).getTime());
                date.setMonth(date.getMonth() + steps);
                break;
            case "week":
                date.setDate(date.getDate() + steps * 7);
                break;
            case "day":
                date.setDate(date.getDate() + steps);
                break;
            default:
                return;
        }
        anchor.value = toISODate(date);
    }

    /** Switches to a mode and puts it back over today. */
    function setMode(next: Exclude<PeriodMode, "range">): void {
        mode.value = next;
        anchor.value = today();
    }

    /** A single day of your choosing. */
    function setDay(iso: string): void {
        mode.value = "day";
        anchor.value = iso;
    }

    /** Two dates of your choosing, put the right way round if they came in reversed. */
    function setRange(start: string, end: string): void {
        mode.value = "range";
        customFrom.value = start <= end ? start : end;
        customTo.value = start <= end ? end : start;
    }

    return {
        mode,
        anchor,
        customFrom,
        customTo,
        from,
        to,
        label,
        days,
        unit,
        canShift,
        isCurrent,
        shift,
        setMode,
        setDay,
        setRange,
    };
});
