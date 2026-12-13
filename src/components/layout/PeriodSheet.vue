<script setup lang="ts">
    import { computed, ref, watch } from "vue";

    import { useBackClose } from "@/composables/useBackClose";
    import { usePeriodStore } from "@/stores/period";
    import { useSettingsStore } from "@/stores/settings";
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
    } from "@/utils/date";

    /**
     * The period picker, opened from the pill in the header.
     *
     * Every tile shows what it would actually select, worked out from today - a month tile
     * that says "December 2026" is read in a glance, where a bare "Month" has to be tried.
     */
    const props = defineProps<{ open: boolean }>();
    const emit = defineEmits<{ close: [] }>();

    const period = usePeriodStore();
    const settings = useSettingsStore();

    /** Whether the two-date sub-screen is open inside the sheet. */
    const showRange = ref(false);

    // Back closes the range screen first, then the sheet - one layer per press.
    useBackClose(
        () => props.open,
        () => emit("close"),
    );
    useBackClose(
        () => props.open && showRange.value,
        () => (showRange.value = false),
    );

    const dayInput = ref<HTMLInputElement | null>(null);
    const draftFrom = ref(period.customFrom);
    const draftTo = ref(period.customTo);

    // Reopening the sheet starts the range screen over from what is actually selected.
    watch(
        () => props.open,
        (open) => {
            if (open) {
                showRange.value = false;
                draftFrom.value = period.customFrom;
                draftTo.value = period.customTo;
            }
        },
    );

    const now = computed(() => today());

    function span(from: string, to: string): string {
        const short = { day: "numeric", month: "short" } as const;
        return `${fromISODate(from).toLocaleDateString(settings.locale, short)} – ${fromISODate(to).toLocaleDateString(settings.locale, short)}`;
    }

    /** The grid, in the order a person reaches for them: shortest first, then the odd ones. */
    const tiles = computed(() => {
        const monthFrom = startOfPeriod(now.value, settings.monthStartDay);
        const monthTo = endOfPeriod(now.value, settings.monthStartDay);
        const month = fromISODate(monthFrom).toLocaleDateString(settings.locale, { month: "long", year: "numeric" });
        return [
            {
                mode: "day" as const,
                badge: "1",
                label: "Today",
                hint: fromISODate(now.value).toLocaleDateString(settings.locale, { day: "numeric", month: "long" }),
                active: period.mode === "day" && period.anchor === now.value,
            },
            {
                mode: "week" as const,
                badge: "7",
                label: "Week",
                hint: span(startOfWeek(now.value), endOfWeek(now.value)),
                active: period.mode === "week",
            },
            {
                mode: "month" as const,
                badge: String(countDays(monthFrom, monthTo)),
                label: "Month",
                hint: month.charAt(0).toUpperCase() + month.slice(1),
                active: period.mode === "month",
            },
            {
                mode: "year" as const,
                badge: String(countDays(startOfYear(now.value), endOfYear(now.value))),
                label: "Year",
                hint: now.value.slice(0, 4),
                active: period.mode === "year",
            },
        ];
    });

    const pickedDay = computed(() => period.mode === "day" && period.anchor !== now.value);
    const rangeHint = computed(() =>
        period.mode === "range" ? span(period.customFrom, period.customTo) : "Any two dates",
    );

    function choose(mode: "day" | "week" | "month" | "year" | "all"): void {
        period.setMode(mode);
        emit("close");
    }

    function openCalendar(): void {
        const input = dayInput.value;
        if (!input) {
            return;
        }
        if (typeof input.showPicker === "function") {
            input.showPicker();
        } else {
            input.click();
        }
    }

    function pickDay(iso: string): void {
        if (iso !== "") {
            period.setDay(iso);
            emit("close");
        }
    }

    function applyRange(): void {
        period.setRange(draftFrom.value, draftTo.value);
        emit("close");
    }
</script>

<template>
    <Teleport to="body">
        <div v-if="open" class="period-overlay" @click.self="emit('close')">
            <section class="period-sheet" role="dialog" aria-modal="true" aria-label="Period">
                <!-- The two-date screen -->
                <template v-if="showRange">
                    <header class="period-sheet__head">
                        <button type="button" class="period-sheet__back" @click="showRange = false">&lsaquo; Back</button>
                        <span class="period-sheet__title">Pick a range</span>
                    </header>

                    <label class="field">
                        <span class="field__label">From</span>
                        <input v-model="draftFrom" class="field__input" type="date" />
                    </label>

                    <label class="field">
                        <span class="field__label">To</span>
                        <input v-model="draftTo" class="field__input" type="date" />
                    </label>

                    <p class="period-sheet__note ft-muted">
                        {{ countDays(draftFrom, draftTo) > 0 ? `${countDays(draftFrom, draftTo)} days` : "The dates will be swapped" }}
                    </p>

                    <button type="button" class="period-sheet__apply" @click="applyRange">Apply</button>
                </template>

                <!-- The list of periods -->
                <template v-else>
                    <header class="period-sheet__head">
                        <span class="period-sheet__title">Period</span>
                        <button type="button" class="period-sheet__close ft-icon-btn" aria-label="Close" @click="emit('close')">
                            <el-icon :size="18"><Close /></el-icon>
                        </button>
                    </header>

                    <button type="button" class="tile tile--wide" :class="{ 'tile--active': period.mode === 'range' }" @click="showRange = true">
                        <el-icon class="tile__icon" :size="22"><Calendar /></el-icon>
                        <span class="tile__label">Pick a range</span>
                        <span class="tile__hint ft-muted">{{ rangeHint }}</span>
                    </button>

                    <div class="tiles">
                        <button
                            v-for="tile in tiles"
                            :key="tile.mode"
                            type="button"
                            class="tile"
                            :class="{ 'tile--active': tile.active }"
                            @click="choose(tile.mode)"
                        >
                            <span class="tile__badge">{{ tile.badge }}</span>
                            <span class="tile__label">{{ tile.label }}</span>
                            <span class="tile__hint ft-muted">{{ tile.hint }}</span>
                        </button>

                        <button type="button" class="tile" :class="{ 'tile--active': pickedDay }" @click="openCalendar">
                            <el-icon class="tile__icon" :size="22"><Calendar /></el-icon>
                            <span class="tile__label">Pick a day</span>
                            <span class="tile__hint ft-muted">{{ pickedDay ? formatDate(period.anchor, settings.locale) : "Any one day" }}</span>
                        </button>

                        <button type="button" class="tile" :class="{ 'tile--active': period.mode === 'all' }" @click="choose('all')">
                            <span class="tile__badge tile__badge--wide">&#8734;</span>
                            <span class="tile__label">All time</span>
                            <span class="tile__hint ft-muted">Every record</span>
                        </button>
                    </div>

                    <input
                        ref="dayInput"
                        class="period-sheet__hidden"
                        type="date"
                        :value="period.mode === 'day' ? period.anchor : now"
                        tabindex="-1"
                        aria-hidden="true"
                        @change="pickDay(($event.target as HTMLInputElement).value)"
                    />
                </template>
            </section>
        </div>
    </Teleport>
</template>

<style scoped>
    .period-overlay {
        position: fixed;
        inset: 0;
        background: rgba(8, 10, 14, 0.45);
        z-index: 2800;
        display: flex;
        align-items: flex-end;
        justify-content: center;
    }

    .period-sheet {
        position: relative;
        width: 100%;
        max-width: 460px;
        max-height: 84dvh;
        overflow-y: auto;
        padding: 12px 12px calc(16px + env(safe-area-inset-bottom));
        background: var(--ft-surface);
        border-radius: var(--ft-radius) var(--ft-radius) 0 0;
    }

    @media (min-width: 900px) {
        .period-overlay {
            align-items: center;
        }

        .period-sheet {
            border-radius: var(--ft-radius);
            box-shadow: 0 20px 60px rgba(0, 0, 0, 0.28);
        }
    }

    .period-sheet__head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 2px 4px 12px;
    }

    .period-sheet__title {
        font-weight: 600;
        font-size: 16px;
    }

    .period-sheet__back {
        border: none;
        background: transparent;
        color: var(--ft-accent);
        font: inherit;
        cursor: pointer;
    }

    .period-sheet__close {
        width: 32px;
        height: 32px;
        border: none;
        border-radius: 50%;
        background: transparent;
        color: var(--ft-text-secondary);
        cursor: pointer;
    }

    .tiles {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
    }

    .tile {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 3px;
        padding: 14px 10px;
        border: 1px solid transparent;
        border-radius: 14px;
        background: var(--ft-surface-muted);
        color: var(--ft-text);
        font: inherit;
        font-size: 15px;
        min-height: var(--ft-tap);
        cursor: pointer;
    }

    .tile--wide {
        width: 100%;
        margin-bottom: 8px;
    }

    .tile--active {
        border-color: var(--ft-accent);
        color: var(--ft-accent);
    }

    .tile__badge {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 26px;
        height: 26px;
        padding: 0 6px;
        border: 1px solid currentcolor;
        border-radius: 13px;
        font-size: 12px;
        font-variant-numeric: tabular-nums;
    }

    .tile__badge--wide {
        font-size: 16px;
        line-height: 1;
    }

    .tile__icon {
        height: 26px;
    }

    .tile__label {
        font-weight: 500;
    }

    .tile__hint {
        font-size: 12px;
        text-align: center;
    }

    .field {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 10px 12px;
        margin-bottom: 8px;
        border-radius: 14px;
        background: var(--ft-surface-muted);
        min-height: var(--ft-tap);
    }

    .field__label {
        font-size: 15px;
    }

    .field__input {
        border: none;
        background: transparent;
        color: var(--ft-text);
        font: inherit;
        text-align: right;
    }

    .period-sheet__note {
        margin: 4px 4px 12px;
        font-size: 13px;
    }

    .period-sheet__apply {
        width: 100%;
        min-height: var(--ft-tap);
        border: none;
        border-radius: 14px;
        background: var(--ft-accent);
        color: #fff;
        font: inherit;
        font-weight: 600;
        cursor: pointer;
    }

    /* Only there to host the system date picker that "Pick a day" opens. */
    .period-sheet__hidden {
        position: absolute;
        width: 1px;
        height: 1px;
        opacity: 0;
        pointer-events: none;
    }
</style>
