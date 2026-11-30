import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { Transaction, TxKind } from "@/types/models";
import { STORAGE_KEYS, loadState } from "@/utils/storage";
import { persist } from "@/utils/persist";
import { createId } from "@/utils/id";
import { round2 } from "@/utils/money";
import { monthKey } from "@/utils/date";

/** One category group over a period, split by subcategory - the source for the Overview breakdown. */
export interface GroupBreakdown {
    /** The group, or "none" for the amounts filed with no category at all. */
    groupId: string;
    total: number;
    /** Largest first. A `subcategoryId` of "none" is what was filed on the group itself. */
    subcategories: { subcategoryId: string; total: number }[];
}

/** A transaction list filter. Empty fields mean "do not filter". */
export interface TxFilter {
    kinds?: TxKind[];
    accountIds?: string[];
    groupIds?: string[];
    dateFrom?: string;
    dateTo?: string;
    search?: string;
}

export const useTransactionsStore = defineStore("transactions", () => {
    const items = ref<Transaction[]>(loadState<Transaction[]>(STORAGE_KEYS.transactions, []));

    persist(STORAGE_KEYS.transactions, items);

    /** All transactions, newest first. */
    const sorted = computed(() =>
        [...items.value].sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1)),
    );

    function byId(id: string): Transaction | undefined {
        return items.value.find((tx) => tx.id === id);
    }

    /** The account balance change over the whole history: expenses and outgoing transfers subtract, income and incoming transfers add. */
    function deltaForAccount(accountId: string): number {
        return round2(
            items.value.reduce((acc, tx) => {
                if (tx.kind === "income" && tx.accountId === accountId) {
                    return acc + tx.amount;
                }
                if (tx.kind === "expense" && tx.accountId === accountId) {
                    return acc - tx.amount;
                }
                if (tx.kind === "transfer") {
                    if (tx.accountId === accountId) {
                        return acc - tx.amount;
                    }
                    if (tx.toAccountId === accountId) {
                        return acc + tx.amount;
                    }
                }
                return acc;
            }, 0),
        );
    }

    function inRange(dateFrom: string, dateTo: string): Transaction[] {
        return sorted.value.filter((tx) => tx.date >= dateFrom && tx.date <= dateTo);
    }

    /** The expense/income total for a period. Transfers are deliberately left out - they are not spending. */
    function totalOf(kind: Exclude<TxKind, "transfer">, dateFrom: string, dateTo: string): number {
        return round2(
            inRange(dateFrom, dateTo)
                .filter((tx) => tx.kind === kind)
                .reduce((acc, tx) => acc + tx.amount, 0),
        );
    }

    function filter(options: TxFilter): Transaction[] {
        const search = options.search?.trim().toLowerCase();
        return sorted.value.filter((tx) => {
            if (options.kinds?.length && !options.kinds.includes(tx.kind)) {
                return false;
            }
            if (
                options.accountIds?.length &&
                !options.accountIds.includes(tx.accountId) &&
                !options.accountIds.includes(tx.toAccountId ?? "")
            ) {
                return false;
            }
            if (options.groupIds?.length && !options.groupIds.includes(tx.groupId ?? "")) {
                return false;
            }
            if (options.dateFrom && tx.date < options.dateFrom) {
                return false;
            }
            if (options.dateTo && tx.date > options.dateTo) {
                return false;
            }
            if (search && !tx.note.toLowerCase().includes(search) && !String(tx.amount).includes(search)) {
                return false;
            }
            return true;
        });
    }

    /** Grouping by day for the transaction list. */
    function groupByDay(list: Transaction[]): { date: string; items: Transaction[] }[] {
        const map = new Map<string, Transaction[]>();
        list.forEach((tx) => {
            const bucket = map.get(tx.date) ?? [];
            bucket.push(tx);
            map.set(tx.date, bucket);
        });
        return [...map.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([date, dayItems]) => ({ date, items: dayItems }));
    }

    /**
     * Per-month totals for the reports: { "2026-08": { expense, income } }.
     *
     * `include` narrows what is counted - the Overview passes the breakdown filter through it so
     * the bars follow the categories that are switched on. Left out, everything counts.
     */
    function monthlyTotals(include?: (tx: Transaction) => boolean): Record<string, { expense: number; income: number }> {
        const result: Record<string, { expense: number; income: number }> = {};
        items.value.forEach((tx) => {
            if (tx.kind === "transfer" || (include !== undefined && !include(tx))) {
                return;
            }
            const key = monthKey(tx.date);
            result[key] ??= { expense: 0, income: 0 };
            result[key][tx.kind] = round2(result[key][tx.kind] + tx.amount);
        });
        return result;
    }

    /** Per-category-group totals for a period - the source for the pie chart. */
    function totalsByGroup(kind: Exclude<TxKind, "transfer">, dateFrom: string, dateTo: string): Record<string, number> {
        const result: Record<string, number> = {};
        inRange(dateFrom, dateTo)
            .filter((tx) => tx.kind === kind)
            .forEach((tx) => {
                const key = tx.groupId ?? "none";
                result[key] = round2((result[key] ?? 0) + tx.amount);
            });
        return result;
    }

    /** Per-subcategory totals inside a single group for a period. */
    function totalsBySubcategory(groupId: string, dateFrom: string, dateTo: string): Record<string, number> {
        const result: Record<string, number> = {};
        inRange(dateFrom, dateTo)
            .filter((tx) => tx.groupId === groupId)
            .forEach((tx) => {
                const key = tx.subcategoryId ?? "none";
                result[key] = round2((result[key] ?? 0) + tx.amount);
            });
        return result;
    }

    /**
     * Groups and their subcategories for a period, largest first - one pass over the range
     * rather than a `totalsBySubcategory` call per group.
     */
    function breakdownByGroup(kind: Exclude<TxKind, "transfer">, dateFrom: string, dateTo: string): GroupBreakdown[] {
        const groups = new Map<string, Map<string, number>>();

        inRange(dateFrom, dateTo)
            .filter((tx) => tx.kind === kind)
            .forEach((tx) => {
                const groupId = tx.groupId ?? "none";
                const subcategoryId = tx.subcategoryId ?? "none";
                const buckets = groups.get(groupId) ?? new Map<string, number>();
                buckets.set(subcategoryId, round2((buckets.get(subcategoryId) ?? 0) + tx.amount));
                groups.set(groupId, buckets);
            });

        return [...groups.entries()]
            .map(([groupId, buckets]) => ({
                groupId,
                total: round2([...buckets.values()].reduce((sum, value) => sum + value, 0)),
                subcategories: [...buckets.entries()]
                    .map(([subcategoryId, total]) => ({ subcategoryId, total }))
                    .sort((a, b) => b.total - a.total),
            }))
            .sort((a, b) => b.total - a.total);
    }

    function add(payload: Omit<Transaction, "id" | "createdAt">): Transaction {
        const tx: Transaction = { ...payload, id: createId(), createdAt: Date.now() };
        items.value.push(tx);
        return tx;
    }

    function update(id: string, patch: Partial<Transaction>): void {
        const index = items.value.findIndex((tx) => tx.id === id);
        if (index !== -1) {
            items.value[index] = { ...items.value[index], ...patch };
        }
    }

    function remove(id: string): void {
        items.value = items.value.filter((tx) => tx.id !== id);
    }

    function removeByAccount(accountId: string): void {
        items.value = items.value.filter((tx) => tx.accountId !== accountId && tx.toAccountId !== accountId);
    }

    function replaceAll(value: Transaction[]): void {
        items.value = value;
    }

    return {
        items,
        sorted,
        byId,
        deltaForAccount,
        inRange,
        totalOf,
        filter,
        groupByDay,
        monthlyTotals,
        totalsByGroup,
        totalsBySubcategory,
        breakdownByGroup,
        add,
        update,
        remove,
        removeByAccount,
        replaceAll,
    };
});
