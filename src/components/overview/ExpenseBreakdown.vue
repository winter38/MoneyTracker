<script setup lang="ts">
    import { computed } from "vue";

    import AppIcon from "@/components/common/AppIcon.vue";
    import { UNCATEGORISED_ICON } from "@/data/icons";
    import { useBreakdownStore } from "@/stores/breakdown";
    import { useCategoriesStore } from "@/stores/categories";
    import { usePeriodStore } from "@/stores/period";
    import { useSettingsStore } from "@/stores/settings";
    import { useTransactionsStore } from "@/stores/transactions";
    import { iconTint } from "@/utils/color";
    import { round2 } from "@/utils/money";

    /**
     * "Where the money goes": what the period was spent on, largest first, with a switch on
     * every category and subcategory.
     *
     * The switches are what makes it readable. One category is usually several times the next
     * one, which squashes everything below it into identical slivers; dropping it out of the
     * sum spreads the rest over the full width again. The same handle puts aside the spending
     * there is no decision to make about - tax, rent - so what is left is the part worth
     * looking at. Nothing is deleted: `useBreakdownStore` only holds what is not being counted.
     *
     * The percentages are of what is switched on, not of the month, which is the whole point -
     * so the card states that total next to the title.
     */
    const breakdown = useBreakdownStore();
    const categories = useCategoriesStore();
    const period = usePeriodStore();
    const settings = useSettingsStore();
    const transactions = useTransactionsStore();

    interface SubRow {
        key: string;
        name: string;
        amount: number;
        visible: boolean;
    }

    interface GroupRow {
        key: string;
        name: string;
        icon: string;
        color: string;
        /** The part of the group that is switched on - what the bar and the percentage show. */
        amount: number;
        /** Everything in the group, switched on or not. Shown when the two differ. */
        fullAmount: number;
        visible: boolean;
        /** Some subcategories on, some off: the group's own box is drawn half-ticked. */
        partial: boolean;
        children: SubRow[];
    }

    const rows = computed<GroupRow[]>(() =>
        transactions.breakdownByGroup("expense", period.from, period.to).map((entry) => {
            const group = categories.groupById(entry.groupId);
            const groupVisible = breakdown.isGroupVisible(entry.groupId);

            const children: SubRow[] = entry.subcategories.map((bucket) => ({
                key: bucket.subcategoryId,
                name:
                    bucket.subcategoryId === "none"
                        ? "Whole group"
                        : (categories.subcategoryById(bucket.subcategoryId)?.name ?? "Deleted subcategory"),
                amount: bucket.total,
                visible: breakdown.isSubcategoryVisible(entry.groupId, bucket.subcategoryId),
            }));

            const amount = round2(children.filter((child) => child.visible).reduce((sum, child) => sum + child.amount, 0));

            return {
                key: entry.groupId,
                name: group?.name ?? "No category",
                icon: group?.icon ?? UNCATEGORISED_ICON,
                color: group?.color ?? "#8a909e",
                amount,
                fullAmount: entry.total,
                visible: groupVisible,
                partial: groupVisible && children.some((child) => !child.visible),
                children,
            };
        }),
    );

    /** The base for the percentages: the sum of what is switched on. */
    const shownTotal = computed(() => round2(rows.value.reduce((sum, row) => sum + row.amount, 0)));

    const hasFilter = computed(() => breakdown.hiddenCount > 0);

    function percentOf(amount: number): number {
        return shownTotal.value > 0 ? Math.round((amount / shownTotal.value) * 100) : 0;
    }

    /**
     * A group with a single bucket has nothing to drill into: its one subcategory row would
     * repeat the group it sits under.
     */
    function isExpandable(row: GroupRow): boolean {
        return row.children.length > 1;
    }
</script>

<template>
    <section class="ft-card">
        <h3 class="ft-section-title breakdown__title">
            <span>Where the money goes</span>
            <span v-if="hasFilter" class="breakdown__shown">
                <span class="ft-amount">{{ settings.money(shownTotal) }}</span>
                <button type="button" class="breakdown__reset" @click="breakdown.showAll()">
                    Show all ({{ breakdown.hiddenCount }} off)
                </button>
            </span>
        </h3>

        <p v-if="!rows.length" class="ft-empty">No expenses in this period</p>

        <!--
            `<details>` rather than a div toggled by a ref: the browser gives it the open/close
            button, the keyboard handling and the aria wiring, and find-in-page opens a closed
            group on a hit instead of walking past it.
        -->
        <component
            :is="isExpandable(row) ? 'details' : 'div'"
            v-for="row in rows"
            :key="row.key"
            class="group"
            :class="{ 'group--off': !row.visible }"
        >
            <component :is="isExpandable(row) ? 'summary' : 'div'" class="group__head">
                <!--
                    `.stop` because inside a <summary> every click reaches the disclosure: without
                    it, ticking the box would also open and close the group under the finger.
                -->
                <label class="switch" @click.stop>
                    <input
                        type="checkbox"
                        :checked="row.visible"
                        :indeterminate="row.partial"
                        :aria-label="`Count ${row.name}`"
                        @change="breakdown.setGroupVisible(row.key, ($event.target as HTMLInputElement).checked)"
                    />
                </label>

                <span class="group__icon" :style="iconTint(row.color)"><AppIcon :icon="row.icon" /></span>

                <div class="group__body">
                    <div class="group__line">
                        <span class="group__name">{{ row.name }}</span>
                        <!--
                            A switched-off group shows what it came to anyway - that figure is
                            the reason it was set aside, and zero would say nothing.
                        -->
                        <span class="ft-amount">
                            {{ settings.money(row.visible ? row.amount : row.fullAmount) }}
                            <!-- Part of the group is switched off, so say what the whole of it was. -->
                            <small v-if="row.visible && row.amount !== row.fullAmount" class="group__full">
                                of {{ settings.money(row.fullAmount) }}
                            </small>
                        </span>
                    </div>
                    <div class="group__meter">
                        <div class="group__bar">
                            <span :style="{ width: `${percentOf(row.amount)}%`, background: row.color }" />
                        </div>
                        <em v-if="row.visible" class="group__percent" :style="{ color: row.color }">{{ percentOf(row.amount) }}%</em>
                        <em v-else class="group__percent ft-muted">off</em>
                    </div>
                </div>
            </component>

            <div v-if="isExpandable(row)" class="subs">
                <label v-for="child in row.children" :key="child.key" class="sub" :class="{ 'sub--off': !child.visible }">
                    <span class="switch">
                        <input
                            type="checkbox"
                            :checked="child.visible"
                            :disabled="!row.visible"
                            @change="breakdown.setSubcategoryVisible(row.key, child.key, ($event.target as HTMLInputElement).checked)"
                        />
                    </span>
                    <span class="sub__name">{{ child.name }}</span>
                    <span class="ft-amount sub__amount">{{ settings.money(child.amount) }}</span>
                </label>
            </div>
        </component>
    </section>
</template>

<style scoped>
    .breakdown__title {
        align-items: flex-start;
    }

    .breakdown__shown {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 2px;
        text-transform: none;
        letter-spacing: normal;
        color: var(--ft-text);
    }

    .breakdown__reset {
        padding: 0;
        border: none;
        background: transparent;
        color: var(--ft-accent);
        font: inherit;
        font-size: 11px;
        font-weight: 500;
        text-transform: none;
        letter-spacing: normal;
        cursor: pointer;
    }

    .group {
        border-bottom: 1px solid var(--ft-border);
    }

    .group:last-of-type {
        border-bottom: none;
    }

    .group__head {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 7px 0;
        /* The marker is replaced by the chevron below, which can be placed where it belongs. */
        list-style: none;
    }

    .group__head::-webkit-details-marker {
        display: none;
    }

    summary.group__head {
        cursor: pointer;
    }

    summary.group__head::after {
        content: "";
        flex: 0 0 auto;
        width: 7px;
        height: 7px;
        margin-inline: 2px 4px;
        border-right: 2px solid var(--ft-text-muted);
        border-bottom: 2px solid var(--ft-text-muted);
        rotate: 45deg;
        transition: rotate 150ms ease;
    }

    details[open] > summary.group__head::after {
        rotate: -135deg;
    }

    @media (prefers-reduced-motion: reduce) {
        summary.group__head::after {
            transition: none;
        }
    }

    /* A switched-off row stays readable - the amount is still worth seeing - but steps back. */
    .group--off .group__icon,
    .group--off .group__body,
    .sub--off .sub__name,
    .sub--off .sub__amount {
        opacity: 0.45;
    }

    .group--off .group__bar {
        visibility: hidden;
    }

    .group__icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 38px;
        height: 38px;
        flex: 0 0 38px;
        border-radius: 50%;
        font-size: 18px;
    }

    .group__body {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 5px;
    }

    .group__line {
        display: flex;
        justify-content: space-between;
        gap: 10px;
        font-size: 14px;
    }

    .group__name {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .group__full {
        margin-left: 4px;
        color: var(--ft-text-muted);
        font-size: 11px;
        font-weight: 400;
    }

    /* The percentage sits to the right of the bar - on the bar itself it covered the fill. */
    .group__meter {
        display: flex;
        align-items: center;
        gap: 8px;
    }

    .group__bar {
        flex: 1;
        min-width: 0;
        height: 8px;
        border-radius: 4px;
        background: var(--ft-surface-muted);
        overflow: hidden;
    }

    .group__bar span {
        display: block;
        height: 100%;
        border-radius: 4px;
        min-width: 2px;
    }

    .group__percent {
        flex: 0 0 38px;
        text-align: right;
        font-size: 11px;
        font-style: normal;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
    }

    .subs {
        padding: 2px 0 8px 48px;
    }

    .sub {
        display: flex;
        align-items: center;
        gap: 10px;
        /* A finger-sized row, as everywhere else that can be tapped. */
        min-height: var(--ft-tap);
        font-size: 13px;
        cursor: pointer;
    }

    .sub__name {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: var(--ft-text-secondary);
    }

    .sub__amount {
        font-size: 13px;
    }

    /* The box is sized in em so it follows the text; the row around it carries the tap area. */
    .switch {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: 0 0 var(--ft-tap);
        min-height: var(--ft-tap);
        cursor: pointer;
    }

    .switch input {
        width: 1.15em;
        height: 1.15em;
        margin: 0;
        cursor: pointer;
    }

    .switch input:disabled {
        cursor: not-allowed;
        opacity: 0.5;
    }
</style>
