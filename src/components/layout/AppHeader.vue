<script setup lang="ts">
    import { onBeforeUnmount, onMounted, ref } from "vue";
    import { useRouter } from "vue-router";

    import PeriodSheet from "@/components/layout/PeriodSheet.vue";
    import { useAccountsStore } from "@/stores/accounts";
    import { usePeriodStore } from "@/stores/period";
    import { useSettingsStore } from "@/stores/settings";

    /**
     * The shared header: the total balance and the period switcher.
     * The period lives in a store, so it is the same on every tab.
     */
    const router = useRouter();
    const accounts = useAccountsStore();
    const period = usePeriodStore();
    const settings = useSettingsStore();

    const root = ref<HTMLElement | null>(null);
    const sheetOpen = ref(false);

    /**
     * The header is sticky, so whatever else wants to stick has to stop below it - the day
     * headings in the transaction list do, and with `top: 0` they slid under here instead,
     * leaving the rows to disappear behind the header and their round icons cut in half.
     *
     * The height is published as a variable rather than written down as a number: it moves
     * with the font size and with how the period line wraps.
     */
    let observer: ResizeObserver | undefined;

    onMounted(() => {
        if (root.value === null) {
            return;
        }
        const publish = (): void => {
            document.documentElement.style.setProperty("--ft-header-height", `${root.value?.offsetHeight ?? 0}px`);
        };
        publish();
        observer = new ResizeObserver(publish);
        observer.observe(root.value);
    });

    onBeforeUnmount(() => {
        observer?.disconnect();
        // Manage and Settings drop the header; anything sticky then starts at the top again.
        document.documentElement.style.removeProperty("--ft-header-height");
    });
</script>

<template>
    <header ref="root" class="app-header">
        <div class="app-header__row">
            <button type="button" class="app-header__icon ft-icon-btn" aria-label="Manage" @click="router.push('/manage')">
                <el-icon :size="20"><Menu /></el-icon>
            </button>

            <div class="app-header__total">
                <span class="app-header__caption">All accounts</span>
                <strong class="ft-amount" :class="{ 'ft-amount--expense': accounts.totalBalance < 0 }">
                    {{ settings.money(accounts.totalBalance) }}
                </strong>
            </div>

            <button type="button" class="app-header__icon ft-icon-btn" aria-label="Settings" @click="router.push('/settings')">
                <el-icon :size="20"><Setting /></el-icon>
            </button>
        </div>

        <div class="app-header__row app-header__row--period">
            <!-- "All time" and a range of your own have no neighbours to step to. -->
            <button
                type="button"
                class="app-header__arrow ft-icon-btn"
                :disabled="!period.canShift"
                :aria-label="`Previous ${period.unit}`"
                @click="period.shift(-1)"
            >
                <el-icon :size="20"><DArrowLeft /></el-icon>
            </button>

            <button
                type="button"
                class="period-pill"
                :class="{ 'period-pill--other': !period.isCurrent }"
                title="Change the period"
                @click="sheetOpen = true"
            >
                <span class="period-pill__days">{{ period.days ?? "&#8734;" }}</span>
                <span class="period-pill__label">{{ period.label }}</span>
                <el-icon class="period-pill__caret" :size="14"><ArrowDown /></el-icon>
            </button>

            <!-- Paging forward is unrestricted: plans and future recurring transactions need looking at too. -->
            <button
                type="button"
                class="app-header__arrow ft-icon-btn"
                :disabled="!period.canShift"
                :aria-label="`Next ${period.unit}`"
                @click="period.shift(1)"
            >
                <el-icon :size="20"><DArrowRight /></el-icon>
            </button>
        </div>

        <PeriodSheet :open="sheetOpen" @close="sheetOpen = false" />
    </header>
</template>

<style scoped>
    .app-header {
        background: var(--ft-surface);
        border-bottom: 1px solid var(--ft-border);
        padding: 8px 10px 10px;
        position: sticky;
        top: 0;
        z-index: 900;
    }

    .app-header__row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
    }

    .app-header__row--period {
        margin-top: 6px;
    }

    .app-header__icon,
    .app-header__arrow {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: var(--ft-tap);
        height: var(--ft-tap);
        flex: 0 0 var(--ft-tap);
        border: none;
        border-radius: 50%;
        background: transparent;
        color: var(--ft-text-secondary);
        font-size: 20px;
        cursor: pointer;
    }

    .app-header__icon:hover,
    .app-header__arrow:hover:not(:disabled) {
        background: var(--ft-surface-muted);
        color: var(--ft-text);
    }

    /* Greyed rather than hidden: the row would jump about every time the mode changed. */
    .app-header__arrow:disabled {
        opacity: 0.3;
        cursor: default;
    }

    .app-header__total {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 1px;
        min-width: 0;
    }

    /* On a wide screen, Manage and Settings are already in the sidebar. */
    @media (min-width: 900px) {
        .app-header__icon {
            visibility: hidden;
        }
    }

    .app-header__caption {
        font-size: 12px;
        color: var(--ft-text-muted);
    }

    .app-header__total strong {
        font-size: 22px;
    }

    .period-pill {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        min-height: 40px;
        min-width: 0;
        padding: 0 18px;
        border: none;
        border-radius: 20px;
        background: var(--ft-surface-muted);
        color: var(--ft-text);
        font: inherit;
        font-weight: 600;
        font-size: 15px;
        cursor: pointer;
    }

    /* A range of your own can be long; it gives way before the arrows do. */
    .period-pill__label {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    /* A period that misses today is highlighted so it is obvious you are not looking at "now". */
    .period-pill--other {
        background: color-mix(in srgb, var(--ft-accent) 16%, var(--ft-surface));
        color: var(--ft-accent);
    }

    .period-pill--other .period-pill__days {
        border-color: currentColor;
        color: currentColor;
    }

    .period-pill__caret {
        flex: 0 0 auto;
        font-size: 14px;
        opacity: 0.9;
    }

    /* Wide enough for "365" and still round for "1", hence min-width over a fixed width. */
    .period-pill__days {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: 0 0 auto;
        min-width: 22px;
        height: 22px;
        padding: 0 5px;
        border-radius: 11px;
        border: 1.5px solid var(--ft-text-muted);
        font-size: 11px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        color: var(--ft-text-secondary);
    }
</style>
