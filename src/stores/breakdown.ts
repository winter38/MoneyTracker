import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { Transaction } from "@/types/models";
import { STORAGE_KEYS, loadState } from "@/utils/storage";
import { persist } from "@/utils/persist";

/**
 * Which expense categories are switched off in the Overview breakdown.
 *
 * Nothing is deleted or changed by this - it only decides what the Overview counts. The point
 * is to be able to put aside what you cannot act on anyway (tax, rent) and to drop the largest
 * category so the rest stop being slivers against it and can be compared with each other.
 *
 * The set holds what is hidden rather than what is shown, so a category added later is counted
 * from the start without anything having to tick it.
 *
 * It is kept in localStorage because the reason for switching something off usually outlives
 * the visit: tax is no more actionable next month. The card always says how many are off and
 * offers to bring them back, so a filter cannot be forgotten about and quietly skew the screen.
 */

/** The bucket a transaction with no category falls into, as in `totalsByGroup`. */
export const NO_GROUP = "none";

/** The key of a category group. */
export function groupKey(groupId?: string): string {
    return groupId ?? NO_GROUP;
}

/**
 * The key of one subcategory bucket inside a group. An amount filed on the group itself rather
 * than on one of its subcategories - "Whole group" in the picker - ends up under `<group>/none`.
 */
export function subcategoryKey(groupId: string | undefined, subcategoryId: string | undefined): string {
    return `${groupKey(groupId)}/${subcategoryId ?? NO_GROUP}`;
}

export const useBreakdownStore = defineStore("breakdown", () => {
    const hidden = ref<string[]>(loadState<string[]>(STORAGE_KEYS.breakdown, []));

    persist(STORAGE_KEYS.breakdown, hidden);

    const hiddenSet = computed(() => new Set(hidden.value));

    const hiddenCount = computed(() => hidden.value.length);

    function isGroupVisible(groupId: string): boolean {
        return !hiddenSet.value.has(groupId);
    }

    function isSubcategoryVisible(groupId: string, subcategoryId: string): boolean {
        return !hiddenSet.value.has(groupId) && !hiddenSet.value.has(`${groupId}/${subcategoryId}`);
    }

    /**
     * Whether a transaction counts towards the Overview figures.
     *
     * Only expenses can be switched off - the breakdown is of spending, and the income side of
     * the screen has no list to tick. Without the kind check an income entry with no category
     * would share the `none` bucket with the uncategorised expenses and disappear with them.
     */
    function isVisible(tx: Transaction): boolean {
        if (tx.kind !== "expense") {
            return true;
        }
        return !hiddenSet.value.has(groupKey(tx.groupId)) && !hiddenSet.value.has(subcategoryKey(tx.groupId, tx.subcategoryId));
    }

    /** Switching a group back on brings its subcategories with it, so the two cannot disagree. */
    function setGroupVisible(groupId: string, visible: boolean): void {
        const prefix = `${groupId}/`;
        const rest = hidden.value.filter((key) => key !== groupId && !key.startsWith(prefix));
        hidden.value = visible ? rest : [...rest, groupId];
    }

    function setSubcategoryVisible(groupId: string, subcategoryId: string, visible: boolean): void {
        const key = `${groupId}/${subcategoryId}`;
        if (visible) {
            hidden.value = hidden.value.filter((entry) => entry !== key && entry !== groupId);
        } else if (!hiddenSet.value.has(key)) {
            hidden.value = [...hidden.value, key];
        }
    }

    function showAll(): void {
        hidden.value = [];
    }

    return {
        hidden,
        hiddenCount,
        isGroupVisible,
        isSubcategoryVisible,
        isVisible,
        setGroupVisible,
        setSubcategoryVisible,
        showAll,
        replaceAll: (value: string[]) => (hidden.value = value),
    };
});
