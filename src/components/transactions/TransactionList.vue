<script setup lang="ts">
    import { computed } from "vue";

    import type { Transaction } from "@/types/models";
    import AppIcon from "@/components/common/AppIcon.vue";
    import { TRANSFER_ICON, UNCATEGORISED_ICON } from "@/data/icons";
    import { useAccountsStore } from "@/stores/accounts";
    import { useCategoriesStore } from "@/stores/categories";
    import { useSettingsStore } from "@/stores/settings";
    import { useTransactionsStore } from "@/stores/transactions";
    import { formatDayHeading } from "@/utils/date";
    import { round2 } from "@/utils/money";
    import { iconTint } from "@/utils/color";

    const props = defineProps<{
        items: Transaction[];
        /**
         * How the rows are banded. "day" is the diary the list has always been; "category"
         * regroups the very same rows under their category, which is the faster way through a
         * long month when you know what you are looking for but not when it happened.
         */
        groupBy?: "day" | "category";
        /** Show the total for each day to the right of the date. */
        showDayTotals?: boolean;
        emptyText?: string;
    }>();

    const emit = defineEmits<{ select: [id: string] }>();

    const accounts = useAccountsStore();
    const categories = useCategoriesStore();
    const settings = useSettingsStore();
    const transactions = useTransactionsStore();

    const byCategory = computed(() => props.groupBy === "category");

    const days = computed(() => (byCategory.value ? [] : transactions.groupByDay(props.items)));

    interface Band {
        key: string;
        name: string;
        items: Transaction[];
    }

    interface CategorySection {
        key: string;
        name: string;
        icon: string;
        color: string;
        total: number;
        /** The subcategories of the group. One band only means there is nothing to split out. */
        bands: Band[];
    }

    /**
     * The rows banded by category, largest first, each group split by subcategory.
     *
     * Transfers have no category at all, so they collect in one band of their own rather than
     * landing in "No category" next to the expenses that simply were not filed.
     */
    const sections = computed<CategorySection[]>(() => {
        if (!byCategory.value) {
            return [];
        }

        const groups = new Map<string, { name: string; icon: string; color: string; bands: Map<string, Band> }>();

        props.items.forEach((tx) => {
            const isTransfer = tx.kind === "transfer";
            const group = isTransfer ? undefined : categories.groupById(tx.groupId);
            const key = isTransfer ? "transfer" : (tx.groupId ?? "none");

            const section = groups.get(key) ?? {
                name: isTransfer ? "Transfers" : (group?.name ?? "No category"),
                icon: isTransfer ? TRANSFER_ICON : (group?.icon ?? UNCATEGORISED_ICON),
                color: group?.color ?? "var(--ft-text-muted)",
                bands: new Map<string, Band>(),
            };

            const bandKey = tx.subcategoryId ?? "none";
            const band = section.bands.get(bandKey) ?? {
                key: bandKey,
                // "Whole group" as in the picker and the Overview breakdown: filed on the
                // group itself rather than on one of its subcategories.
                name: bandKey === "none" ? "Whole group" : (categories.subcategoryById(bandKey)?.name ?? "Deleted subcategory"),
                items: [] as Transaction[],
            };
            band.items.push(tx);

            section.bands.set(bandKey, band);
            groups.set(key, section);
        });

        return [...groups.entries()]
            .map(([key, section]) => {
                const bands = [...section.bands.values()].sort((a, b) => sumOf(b.items) - sumOf(a.items));
                return {
                    key,
                    name: section.name,
                    icon: section.icon,
                    color: section.color,
                    total: sumOf(bands.flatMap((band) => band.items)),
                    bands,
                };
            })
            .sort((a, b) => b.total - a.total);
    });

    /**
     * What went through a band. Not the signed net the day headings show: a day mixes money in
     * with money out, a category is one direction, and the question there is how much of it.
     */
    function sumOf(items: Transaction[]): number {
        return round2(items.reduce((acc, tx) => acc + tx.amount, 0));
    }

    /** The row icon: the category emoji, or an arrow for a transfer. */
    function iconFor(tx: Transaction): string {
        if (tx.kind === "transfer") {
            return TRANSFER_ICON;
        }
        return categories.groupById(tx.groupId)?.icon ?? UNCATEGORISED_ICON;
    }

    function titleFor(tx: Transaction): string {
        if (tx.kind === "transfer") {
            return `${accounts.byId(tx.accountId)?.name ?? "?"} → ${accounts.byId(tx.toAccountId)?.name ?? "?"}`;
        }
        return categories.labelFor(tx.groupId, tx.subcategoryId);
    }

    function subtitleFor(tx: Transaction): string {
        const parts = [tx.note].filter(Boolean);
        if (tx.kind !== "transfer") {
            parts.push(accounts.byId(tx.accountId)?.name ?? "");
        }
        return parts.filter(Boolean).join(" · ");
    }

    function signFor(tx: Transaction): string {
        if (tx.kind === "expense") {
            return "−";
        }
        return tx.kind === "income" ? "+" : "";
    }

    function colorFor(tx: Transaction): string {
        return categories.groupById(tx.groupId)?.color ?? "var(--ft-text-muted)";
    }

    interface Row {
        key: string;
        kind: "head" | "subhead" | "tx";
        title?: string;
        total?: number;
        /** Category headings carry the category's own icon; day headings have none. */
        icon?: string;
        color?: string;
        tx?: Transaction;
    }

    /**
     * Both modes flattened into one list of headings and rows.
     *
     * Flat rather than nested sections because the headings are `position: sticky`: nesting
     * them puts a heading inside a scroll context of its own, where it sticks to its section
     * instead of to the window, which is the bug the day headings already had once.
     */
    const rows = computed<Row[]>(() => {
        if (byCategory.value) {
            return sections.value.flatMap((section) => [
                {
                    key: `h:${section.key}`,
                    kind: "head" as const,
                    title: section.name,
                    total: section.total,
                    icon: section.icon,
                    color: section.color,
                },
                ...section.bands.flatMap((band) => [
                    // A single band is the group itself - a sub-heading there would just repeat it.
                    ...(section.bands.length > 1
                        ? [{ key: `s:${section.key}:${band.key}`, kind: "subhead" as const, title: band.name, total: sumOf(band.items) }]
                        : []),
                    ...band.items.map((tx) => ({ key: tx.id, kind: "tx" as const, tx })),
                ]),
            ]);
        }

        return days.value.flatMap((day) => [
            {
                key: `h:${day.date}`,
                kind: "head" as const,
                title: formatDayHeading(day.date, settings.locale),
                total: props.showDayTotals ? dayTotal(day.items) : undefined,
            },
            ...day.items.map((tx) => ({ key: tx.id, kind: "tx" as const, tx })),
        ]);
    });

    /** The day total: income minus expenses; transfers do not count. */
    function dayTotal(items: Transaction[]): number {
        return round2(
            items.reduce((acc, tx) => {
                if (tx.kind === "income") {
                    return acc + tx.amount;
                }
                if (tx.kind === "expense") {
                    return acc - tx.amount;
                }
                return acc;
            }, 0),
        );
    }
</script>

<template>
    <div class="tx-list">
        <p v-if="!days.length && !sections.length" class="ft-empty">{{ emptyText ?? "No transactions yet" }}</p>

        <!-- The same row in both modes; only the bands around it change. -->
        <template v-for="row in rows" :key="row.key">
            <header v-if="row.kind === 'head'" class="tx-list__day-head">
                <span class="tx-list__head-text">
                    <AppIcon v-if="row.icon" :icon="row.icon" :style="{ color: row.color }" />
                    {{ row.title }}
                </span>
                <span v-if="row.total !== undefined" class="ft-amount ft-muted">{{ settings.money(row.total) }}</span>
            </header>

            <h4 v-else-if="row.kind === 'subhead'" class="tx-list__sub-head">
                <span>{{ row.title }}</span>
                <span class="ft-amount">{{ settings.money(row.total ?? 0) }}</span>
            </h4>

            <button v-else type="button" class="tx-row" @click="emit('select', row.tx!.id)">
                <span class="ft-avatar" :style="iconTint(colorFor(row.tx!))"><AppIcon :icon="iconFor(row.tx!)" /></span>

                <span class="tx-row__text">
                    <span class="tx-row__title">{{ titleFor(row.tx!) }}</span>
                    <span v-if="subtitleFor(row.tx!)" class="tx-row__subtitle ft-muted">{{ subtitleFor(row.tx!) }}</span>
                </span>

                <span class="ft-amount" :class="`ft-amount--${row.tx!.kind}`">
                    {{ signFor(row.tx!) }}{{ settings.money(row.tx!.amount) }}
                </span>
            </button>
        </template>
    </div>
</template>

<style scoped>
    .tx-list__day-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 10px 16px 6px;
        font-size: 12px;
        font-weight: 600;
        color: var(--ft-text-muted);
        text-transform: uppercase;
        letter-spacing: 0.03em;
        position: sticky;
        /* Below the app header, not under it: at 0 the heading hid behind it and the rows
           scrolled away under the header with their icons sliced across. */
        top: var(--ft-header-height, 0px);
        background: var(--ft-surface);
        z-index: 1;
    }

    .tx-list__head-text {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .tx-list__sub-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin: 0;
        padding: 8px 16px 4px;
        font-size: 12px;
        font-weight: 600;
        color: var(--ft-text-secondary);
        background: var(--ft-surface-muted);
    }

    .tx-row {
        display: flex;
        align-items: center;
        gap: 12px;
        width: 100%;
        padding: 10px 16px;
        border: none;
        background: transparent;
        text-align: left;
        cursor: pointer;
        font: inherit;
        color: inherit;
        border-top: 1px solid var(--ft-border);
    }

    .tx-row:hover {
        background: var(--ft-surface-muted);
    }

    .tx-row__text {
        display: flex;
        flex-direction: column;
        gap: 2px;
        flex: 1;
        min-width: 0;
    }

    .tx-row__title {
        font-weight: 500;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .tx-row__subtitle {
        font-size: 12px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
</style>
