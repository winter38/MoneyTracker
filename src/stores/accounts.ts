import { defineStore } from "pinia";
import { computed, ref } from "vue";

import type { Account } from "@/types/models";
import { STORAGE_KEYS, loadState } from "@/utils/storage";
import { persist } from "@/utils/persist";
import { createId } from "@/utils/id";
import { round2 } from "@/utils/money";
import { useTransactionsStore } from "@/stores/transactions";

export const useAccountsStore = defineStore("accounts", () => {
    const items = ref<Account[]>(loadState<Account[]>(STORAGE_KEYS.accounts, []));

    persist(STORAGE_KEYS.accounts, items);

    /**
     * The account the last transaction was booked to. Cash or card is the one choice that
     * hardly changes from day to day, so the add form opens on whatever was used last
     * instead of always on the first account in the list.
     */
    const lastUsedId = ref(loadState<string>(STORAGE_KEYS.lastAccount, ""));

    persist(STORAGE_KEYS.lastAccount, lastUsedId);

    const active = computed(() => items.value.filter((account) => !account.archived).sort((a, b) => a.order - b.order));
    const all = computed(() => [...items.value].sort((a, b) => a.order - b.order));

    /**
     * The account a new transaction starts on. The remembered one is looked up in `active`,
     * so an account that has since been archived or deleted falls back to the first one
     * instead of leaving the form on an account the user can no longer see.
     */
    const defaultId = computed(() => active.value.find((account) => account.id === lastUsedId.value)?.id ?? active.value[0]?.id ?? "");

    /** Called after a transaction is saved - that account becomes the default for the next one. */
    function remember(id: string): void {
        lastUsedId.value = id;
    }

    function byId(id: string | undefined): Account | undefined {
        return id ? items.value.find((account) => account.id === id) : undefined;
    }

    /** Current balance: the initial balance plus the movement across all of the account transactions. */
    function balanceOf(accountId: string): number {
        const account = byId(accountId);
        if (!account) {
            return 0;
        }
        const transactions = useTransactionsStore();
        return round2(account.initialBalance + transactions.deltaForAccount(accountId));
    }

    const totalBalance = computed(() => round2(active.value.reduce((acc, account) => acc + balanceOf(account.id), 0)));

    function add(payload: Omit<Account, "id" | "order" | "archived">): Account {
        const account: Account = {
            ...payload,
            id: createId(),
            archived: false,
            order: items.value.length,
        };
        items.value.push(account);
        return account;
    }

    function update(id: string, patch: Partial<Account>): void {
        const index = items.value.findIndex((account) => account.id === id);
        if (index !== -1) {
            items.value[index] = { ...items.value[index], ...patch };
        }
    }

    /**
     * Deletes an account together with its transactions.
     * To keep the history, archiving is better - see `update(id, { archived: true })`.
     */
    function remove(id: string): void {
        const transactions = useTransactionsStore();
        transactions.removeByAccount(id);
        items.value = items.value.filter((account) => account.id !== id);
        if (lastUsedId.value === id) {
            lastUsedId.value = "";
        }
    }

    function reorder(ordered: Account[]): void {
        ordered.forEach((account, index) => update(account.id, { order: index }));
    }

    function replaceAll(value: Account[]): void {
        items.value = value;
    }

    return { items, active, all, lastUsedId, defaultId, remember, byId, balanceOf, totalBalance, add, update, remove, reorder, replaceAll };
});
