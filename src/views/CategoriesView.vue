<script setup lang="ts">
    import { computed, ref, watch } from "vue";
    import { useRouter } from "vue-router";

    import { mdiFormatListBulleted, mdiTune, mdiViewGridOutline } from "@mdi/js";

    import type { CategoryKind } from "@/types/models";
    import AppIcon from "@/components/common/AppIcon.vue";
    import CategorySheet from "@/components/categories/CategorySheet.vue";
    import { useBudgetsStore } from "@/stores/budgets";
    import { useCategoriesStore } from "@/stores/categories";
    import { usePeriodStore } from "@/stores/period";
    import { useSettingsStore } from "@/stores/settings";
    import { useTransactionsStore } from "@/stores/transactions";
    import { useLongPress } from "@/composables/useLongPress";
    import { iconTint } from "@/utils/color";

    /**
     * The Categories screen: the split of the period in one bar across the top, the categories
     * below it as a grid of icons or as rows, and a tap on a category opens the add form for it.
     *
     * The bar replaced a donut in the middle of the screen. The ring forced the tiles into a
     * hand-written layout around it (four on top, one on each side, the rest below) and still
     * left the lower half of a phone screen empty; a bar is the same information in 10 pixels,
     * and the categories beneath it can then sit on a plain even grid.
     */
    const emit = defineEmits<{ addToCategory: [groupId: string, kind: CategoryKind] }>();

    const router = useRouter();
    const budgets = useBudgetsStore();
    const categories = useCategoriesStore();
    const period = usePeriodStore();
    const settings = useSettingsStore();
    const transactions = useTransactionsStore();

    const kind = ref<CategoryKind>("expense");

    /** How many transactions each group holds in this period - shown on the details sheet. */
    const counts = computed(() => {
        const map: Record<string, number> = {};
        transactions.filter({ kinds: [kind.value], dateFrom: period.from, dateTo: period.to }).forEach((tx) => {
            if (tx.groupId !== undefined) {
                map[tx.groupId] = (map[tx.groupId] ?? 0) + 1;
            }
        });
        return map;
    });

    const rows = computed(() => {
        const totals = transactions.totalsByGroup(kind.value, period.from, period.to);
        return categories
            .tree(kind.value)
            .map((node) => ({
                id: node.group.id,
                name: node.group.name,
                icon: node.group.icon,
                color: node.group.color,
                spent: totals[node.group.id] ?? 0,
                planned: budgets.amountFor(node.group.id),
                count: counts.value[node.group.id] ?? 0,
            }))
            .sort((a, b) => b.spent - a.spent);
    });

    const expenseTotal = computed(() => transactions.totalOf("expense", period.from, period.to));
    const incomeTotal = computed(() => transactions.totalOf("income", period.from, period.to));

    const total = computed(() => (kind.value === "expense" ? expenseTotal.value : incomeTotal.value));

    /** Only non-zero groups get a band: a zero one would be an invisible sliver with a tap target. */
    const banded = computed(() => rows.value.filter((row) => row.spent > 0));

    const biggest = computed(() => banded.value[0]?.spent ?? 0);

    /* ---------- Singling a category out ---------- */

    /**
     * Tapping a band dims every other category and puts that one's figure in the header, which
     * is how a small slice becomes readable. Tapping an icon still records a transaction - that
     * is what this screen is for - so the bar is the only thing that selects.
     */
    const pickedId = ref<string | null>(null);
    const picked = computed(() => banded.value.find((row) => row.id === pickedId.value) ?? null);

    function toggleBand(groupId: string): void {
        pickedId.value = pickedId.value === groupId ? null : groupId;
    }

    /** A category singled out in December says nothing about January, and may not even be there. */
    watch([kind, () => period.from, () => period.to], () => (pickedId.value = null));

    function isDimmed(groupId: string): boolean {
        return pickedId.value !== null && pickedId.value !== groupId;
    }

    function share(amount: number): number {
        return total.value === 0 ? 0 : Math.round((amount / total.value) * 100);
    }

    const headAmount = computed(() => (picked.value === null ? total.value : picked.value.spent));

    /**
     * How the period is going, read off the two totals and shown as the colour of the note.
     *
     * The flat band is checked before the percentage one, so "within a hundred either way"
     * reads as level whatever the size of the month - in a month that earned 300 a tenth of
     * it is 30, which is not a number worth turning the note red over.
     */
    const LEVEL_BAND = 100;
    const SLIGHTLY_OVER = 0.1;

    type Tone = "ahead" | "level" | "over" | "deep";

    const tone = computed<Tone | null>(() => {
        // A picked category says a name and a share, which neither total has a verdict on.
        if (picked.value !== null) {
            return null;
        }
        const left = incomeTotal.value - expenseTotal.value;
        if (Math.abs(left) <= LEVEL_BAND) {
            return "level";
        }
        if (left > 0) {
            return "ahead";
        }
        // Nothing earned at all: a share of zero says nothing, and all of it is overspend.
        if (incomeTotal.value === 0) {
            return "deep";
        }
        return -left <= incomeTotal.value * SLIGHTLY_OVER ? "over" : "deep";
    });

    const headNote = computed(() => {
        if (picked.value !== null) {
            return `${picked.value.name} · ${share(picked.value.spent)}%`;
        }
        const other = kind.value === "expense" ? incomeTotal.value : expenseTotal.value;
        return kind.value === "expense" ? `of ${settings.money(other)} earned` : `${settings.money(other)} spent`;
    });

    const hint = computed(() =>
        picked.value === null
            ? "Tap a category to record a transaction, hold it to see what is already there"
            : `Tap the band again to let go of ${picked.value.name}`,
    );

    /* ---------- Opening a category ---------- */

    /**
     * Holding a category opens its details instead of adding a transaction: the quickest way
     * to the entries already booked to it this month.
     */
    const heldId = ref<string | null>(null);
    const held = computed(() => rows.value.find((row) => row.id === heldId.value) ?? null);
    const press = useLongPress<string>((id) => (heldId.value = id));

    function onCategoryClick(groupId: string): void {
        // A hold is followed by a click on most browsers - without this the category would also
        // open the add screen behind the sheet.
        if (press.consumed()) {
            return;
        }
        emit("addToCategory", groupId, kind.value);
    }

    function openHeld(path: string, query?: Record<string, string>): void {
        heldId.value = null;
        router.push({ path, query });
    }

    /**
     * The list lands filtered to this category. Only the group travels in the query: the list
     * already follows the month in the header, and pinning dates here would freeze it so the
     * arrows up there would appear dead.
     */
    function showHeldTransactions(): void {
        const groupId = heldId.value;
        if (groupId === null) {
            return;
        }
        openHeld("/transactions", { group: groupId });
    }
</script>

<template>
    <div class="categories">
        <div class="categories__switch">
            <el-segmented
                v-model="kind"
                :options="[
                    { label: 'Expenses', value: 'expense' },
                    { label: 'Income', value: 'income' },
                ]"
            />

            <div class="view-switch" role="group" aria-label="How to show the categories">
                <button
                    type="button"
                    class="view-switch__button"
                    :class="{ 'view-switch__button--on': settings.categoriesView === 'icons' }"
                    :aria-pressed="settings.categoriesView === 'icons'"
                    aria-label="Show the categories as icons"
                    @click="settings.update({ categoriesView: 'icons' })"
                >
                    <AppIcon :icon="mdiViewGridOutline" />
                </button>
                <button
                    type="button"
                    class="view-switch__button"
                    :class="{ 'view-switch__button--on': settings.categoriesView === 'list' }"
                    :aria-pressed="settings.categoriesView === 'list'"
                    aria-label="Show the categories as a list"
                    @click="settings.update({ categoriesView: 'list' })"
                >
                    <AppIcon :icon="mdiFormatListBulleted" />
                </button>
            </div>

            <!-- The same icon the sidebar gives Manage, which is where this goes. -->
            <button
                type="button"
                class="configure"
                aria-label="Configure categories"
                title="Configure categories"
                @click="router.push('/manage')"
            >
                <AppIcon :icon="mdiTune" />
            </button>
        </div>

        <div class="summary">
            <div class="summary__line">
                <strong class="ft-amount summary__total" :class="kind === 'expense' ? 'ft-amount--expense' : 'ft-amount--income'">
                    {{ settings.compactMoney(headAmount) }}
                </strong>
                <span class="summary__note" :class="tone === null ? 'ft-muted' : `summary__note--${tone}`">{{ headNote }}</span>
            </div>

            <!--
                One strip rather than eight pills: only the two ends are rounded, so the bands
                read as parts of a whole. Each band is a 40px-tall transparent button around a
                10px bar, because a 10px tap target is not one.
            -->
            <div v-if="banded.length" class="bar">
                <button
                    v-for="row in banded"
                    :key="row.id"
                    type="button"
                    class="bar__band"
                    :style="{ flexGrow: row.spent }"
                    :aria-pressed="pickedId === row.id"
                    :aria-label="`${row.name}, ${settings.money(row.spent)}, ${share(row.spent)}%`"
                    @click="toggleBand(row.id)"
                >
                    <span class="bar__fill" :style="{ background: row.color, opacity: isDimmed(row.id) ? 0.28 : 1 }" />
                </button>
            </div>
            <div v-else class="bar bar--empty" />
        </div>

        <div v-if="!rows.length" class="ft-empty">No categories yet - add them in Manage</div>

        <div v-else-if="settings.categoriesView === 'icons'" class="grid">
            <button
                v-for="row in rows"
                :key="row.id"
                type="button"
                class="tile"
                :class="{ 'tile--dimmed': isDimmed(row.id) }"
                @pointerdown="press.start($event, row.id)"
                @pointermove="press.move"
                @pointerup="press.cancel"
                @pointerleave="press.cancel"
                @pointercancel="press.cancel"
                @contextmenu.prevent
                @click="onCategoryClick(row.id)"
            >
                <span class="tile__icon" :class="{ 'tile__icon--picked': pickedId === row.id }" :style="iconTint(row.color)">
                    <AppIcon :icon="row.icon" />
                </span>
                <span class="tile__name">{{ row.name }}</span>
                <span class="tile__spent" :style="{ color: row.spent > 0 ? row.color : 'var(--ft-text-muted)' }">
                    {{ settings.compactMoney(row.spent) }}
                </span>
                <span v-if="row.planned > 0" class="tile__planned ft-muted">of {{ settings.compactMoney(row.planned) }}</span>
            </button>
        </div>

        <div v-else class="ft-card list">
            <button
                v-for="row in rows"
                :key="row.id"
                type="button"
                class="row"
                :class="{ 'row--dimmed': isDimmed(row.id), 'row--picked': pickedId === row.id }"
                :style="pickedId === row.id ? { background: `color-mix(in srgb, ${row.color} 12%, transparent)` } : undefined"
                @pointerdown="press.start($event, row.id)"
                @pointermove="press.move"
                @pointerup="press.cancel"
                @pointerleave="press.cancel"
                @pointercancel="press.cancel"
                @contextmenu.prevent
                @click="onCategoryClick(row.id)"
            >
                <span class="row__icon" :style="iconTint(row.color)"><AppIcon :icon="row.icon" /></span>
                <span class="row__main">
                    <span class="row__name">{{ row.name }}</span>
                    <span class="row__track">
                        <span
                            class="row__fill"
                            :style="{ background: row.color, width: `${biggest === 0 ? 0 : Math.max(4, (row.spent / biggest) * 100)}%` }"
                        />
                    </span>
                </span>
                <span class="row__figures">
                    <span class="row__spent" :style="{ color: row.spent > 0 ? row.color : 'var(--ft-text-muted)' }">
                        {{ settings.compactMoney(row.spent) }}
                    </span>
                    <span class="row__share ft-muted">{{ share(row.spent) }}%</span>
                </span>
            </button>
        </div>

        <p v-if="rows.length" class="categories__hint ft-muted">{{ hint }}</p>

        <CategorySheet
            v-if="held"
            :open="held !== null"
            :name="held.name"
            :icon="held.icon"
            :color="held.color"
            :spent="held.spent"
            :planned="held.planned"
            :count="held.count"
            :period-label="period.label"
            :period-total="total"
            @close="heldId = null"
            @edit="openHeld('/manage')"
            @budget="openHeld('/budget')"
            @transactions="showHeldTransactions"
        />
    </div>
</template>

<style scoped>
    .categories {
        display: flex;
        flex-direction: column;
        gap: 12px;
    }

    /*
     * One line at every width. "Configure" used to be a word, and on a 360 px phone it dropped
     * to a line of its own and pushed the whole screen down by 44 px.
     */
    .categories__switch {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
    }

    .categories__switch > :last-child {
        margin-left: auto;
    }

    .configure {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: 0 0 auto;
        width: var(--ft-tap);
        height: 38px;
        border: none;
        border-radius: var(--ft-radius-sm);
        background: transparent;
        color: var(--ft-accent);
        font-size: 20px;
        cursor: pointer;
    }

    .configure:hover {
        background: var(--ft-surface-muted);
    }

    .categories__hint {
        margin: 2px 0 0;
        font-size: 12px;
        text-align: center;
        text-wrap: pretty;
    }

    /* ---------- The view switch ---------- */

    .view-switch {
        display: flex;
        gap: 2px;
        padding: 2px;
        border-radius: var(--ft-radius-sm);
        background: var(--ft-surface-muted);
    }

    .view-switch__button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: var(--ft-tap);
        height: 34px;
        border: none;
        border-radius: 8px;
        background: transparent;
        color: var(--ft-text-muted);
        font-size: 18px;
        cursor: pointer;
    }

    .view-switch__button--on {
        background: var(--ft-surface);
        color: var(--ft-text);
        box-shadow: var(--ft-shadow);
    }

    /* ---------- The total and the bar ---------- */

    .summary {
        display: flex;
        flex-direction: column;
        gap: 6px;
    }

    .summary__line {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 10px;
    }

    .summary__total {
        font-size: 28px;
        line-height: 1.05;
    }

    .summary__note--ahead {
        color: var(--ft-income);
    }

    .summary__note--level {
        color: var(--ft-warn);
    }

    .summary__note--over {
        color: var(--ft-alert);
    }

    .summary__note--deep {
        color: var(--ft-expense);
    }

    .summary__note {
        font-size: 13px;
        /* A long category name shortens instead of pushing the total off the screen. */
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .bar {
        display: flex;
        gap: 2px;
        height: 40px;
        align-items: center;
    }

    .bar--empty {
        height: 10px;
        border-radius: 5px;
        background: var(--ft-surface-muted);
    }

    .bar__band {
        /* `flex-grow` carries the amount; the basis is zero so the widths are pure proportions. */
        flex: 0 1 0;
        min-width: 6px;
        height: 100%;
        display: flex;
        align-items: center;
        padding: 0;
        border: none;
        background: none;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
    }

    .bar__fill {
        display: block;
        width: 100%;
        height: 10px;
        transition: opacity 0.15s ease;
    }

    /* Rounded at the two ends only, so the bands read as one strip and not as eight pills. */
    .bar__band:first-child .bar__fill {
        border-radius: 5px 0 0 5px;
    }

    .bar__band:last-child .bar__fill {
        border-radius: 0 5px 5px 0;
    }

    .bar__band:focus-visible {
        outline: 2px solid var(--ft-accent);
        outline-offset: 2px;
        border-radius: 3px;
    }

    /* ---------- Icons ---------- */

    .grid {
        display: grid;
        /* One rule for every width: four columns on a phone, as many as fit on a desktop. */
        grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
        gap: 16px 6px;
    }

    .tile {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
        min-width: 0;
        padding: 4px 2px;
        border: none;
        background: transparent;
        font: inherit;
        color: inherit;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition: opacity 0.15s ease;
        /*
            Holding a category is our own gesture: without these the browser answers it first -
            Android starts selecting the label, iOS throws up its callout menu.
        */
        user-select: none;
        -webkit-touch-callout: none;
        touch-action: manipulation;
    }

    .tile:active {
        opacity: 0.6;
    }

    .tile--dimmed {
        opacity: 0.38;
    }

    .tile__icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 54px;
        height: 54px;
        border-radius: 50%;
        font-size: 26px;
        line-height: 1;
    }

    .tile__icon--picked {
        box-shadow: 0 0 0 2px currentcolor;
    }

    .tile__name {
        font-size: 12px;
        line-height: 1.25;
        color: var(--ft-text);
        max-width: 100%;
        /* Two lines instead of clipping: "Cafes and restaurants" should be readable in full. */
        display: -webkit-box;
        -webkit-line-clamp: 2;
        line-clamp: 2;
        -webkit-box-orient: vertical;
        /* A box that is always two lines tall keeps the amount below it in the same place
           whatever the month shows. */
        -webkit-box-pack: center;
        overflow: hidden;
        height: 2.5em;
        text-align: center;
        /* A single long word ("Entertainment") breaks instead of running out of the tile. */
        overflow-wrap: anywhere;
    }

    /* Amounts stay inside the cell width - otherwise neighbouring tiles overlap. */
    .tile__spent,
    .tile__planned {
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .tile__spent {
        font-size: 13px;
        line-height: 1.3;
        min-height: 1.3em;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
    }

    .tile__planned {
        font-size: 11px;
    }

    /* ---------- Rows ---------- */

    .list {
        padding: 0;
        overflow: hidden;
    }

    .row {
        width: 100%;
        min-height: 56px;
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 9px 13px;
        border: none;
        background: transparent;
        font: inherit;
        color: inherit;
        text-align: left;
        cursor: pointer;
        -webkit-tap-highlight-color: transparent;
        transition: opacity 0.15s ease;
        user-select: none;
        -webkit-touch-callout: none;
        touch-action: manipulation;
    }

    .row + .row {
        border-top: 1px solid var(--ft-border);
    }

    .row:active {
        opacity: 0.6;
    }

    .row--dimmed {
        opacity: 0.42;
    }

    .row__icon {
        flex: 0 0 38px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 38px;
        height: 38px;
        border-radius: 11px;
        font-size: 20px;
        line-height: 1;
    }

    .row__main {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 6px;
    }

    .row__name {
        font-size: 14px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .row__track {
        display: block;
        height: 4px;
        border-radius: 2px;
        background: var(--ft-surface-muted);
        overflow: hidden;
    }

    .row__fill {
        display: block;
        height: 100%;
        border-radius: 2px;
    }

    .row__figures {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 2px;
        white-space: nowrap;
    }

    .row__spent {
        font-size: 14px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
    }

    .row__share {
        font-size: 11px;
    }
</style>
