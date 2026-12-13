<script setup lang="ts">
    import { computed, ref } from "vue";
    import { ElMessage } from "element-plus";

    import PageHeader from "@/components/layout/PageHeader.vue";
    import { openPrivacyNotice } from "@/composables/usePrivacyNotice";
    import { confirm } from "@/composables/useConfirm";
    import { useAccountsStore } from "@/stores/accounts";
    import { useCategoriesStore } from "@/stores/categories";
    import { useRecurringStore } from "@/stores/recurring";
    import { useSettingsStore } from "@/stores/settings";
    import { useTransactionsStore } from "@/stores/transactions";
    import { downloadBackup, downloadCsv, parseBackup, restoreBackup } from "@/utils/backup";
    import { applyImportPlan, prepareOneMoneyImport, type ImportPlan } from "@/utils/import1money";
    import { clearAll, usedBytes } from "@/utils/storage";

    const accounts = useAccountsStore();
    const categories = useCategoriesStore();
    const recurring = useRecurringStore();
    const settings = useSettingsStore();
    const transactions = useTransactionsStore();

    const fileInput = ref<HTMLInputElement | null>(null);
    const oneMoneyInput = ref<HTMLInputElement | null>(null);
    // Reading a database means fetching the SQLite engine first, which takes a moment on a phone.
    const importing = ref(false);

    const CURRENCIES = ["EUR", "USD", "GBP", "PLN", "CZK", "SEK", "NOK", "CHF"];

    const storageInfo = computed(() => {
        const kb = usedBytes() / 1024;
        // The practical localStorage limit is around 5 MB per site.
        const percent = Math.min(100, Math.round((kb / 5120) * 100));
        return { kb: kb.toFixed(1), percent };
    });

    const stats = computed(() => ({
        transactions: transactions.items.length,
        accounts: accounts.items.length,
        groups: categories.groups.length,
        subcategories: categories.subcategories.length,
        recurring: recurring.items.length,
    }));

    function pickFile(): void {
        fileInput.value?.click();
    }

    async function onFileChosen(event: Event): Promise<void> {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];
        if (!file) {
            return;
        }
        try {
            const text = await file.text();
            const backup = parseBackup(text);
            const agreed = await confirm({
                title: "Restore from a backup",
                lines: [
                    `In the file: ${backup.transactions.length} transactions, ${backup.accounts?.length ?? 0} accounts.`,
                    "The current data in this browser will be replaced completely.",
                ],
                confirmText: "Replace",
                danger: true,
            });
            if (!agreed) {
                return;
            }
            restoreBackup(backup);
            ElMessage.success("Data restored");
        } catch (error) {
            if (error instanceof Error && error.message) {
                ElMessage.error(error.message);
            }
        } finally {
            input.value = "";
        }
    }

    function pickOneMoneyFile(): void {
        oneMoneyInput.value?.click();
    }

    const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

    /**
     * The summary shown before anything is written - an import is easy to start by accident.
     *
     * One entry per paragraph, and plain text: the dates and names in here come out of the
     * file being imported, and the dialog they used to be fed to parsed them as HTML.
     */
    function describePlan(plan: ImportPlan): string[] {
        const lines = [
            `Backup from ${plan.takenAt}.`,
            `${plan.transactions.length} transactions from ${plan.dateFrom} to ${plan.dateTo}: ` +
                `${settings.money(plan.totals.expense)} spent, ${settings.money(plan.totals.income)} received.`,
            `New: ${plural(plan.accounts.length, "account", "accounts")}, ` +
                `${plural(plan.groups.length, "category", "categories")}, ` +
                `${plural(plan.subcategories.length, "subcategory", "subcategories")}.`,
        ];
        const matched = plan.matched.accounts + plan.matched.groups + plan.matched.subcategories;
        if (matched > 0) {
            lines.push(`${matched} accounts and categories matched by name to the ones you already have.`);
        }
        if (plan.accounts.length > 0) {
            lines.push("1Money keeps no starting balance in the backup, so the new accounts start from zero - set it in Accounts.");
        }
        if (plan.skipped.scheduled > 0) {
            lines.push(`${plural(plan.skipped.scheduled, "scheduled future entry is", "scheduled future entries are")} left out.`);
        }
        if (plan.skipped.alreadyImported > 0) {
            lines.push(`${plan.skipped.alreadyImported} were imported from this file before and are skipped.`);
        }
        if (plan.skipped.unresolved > 0) {
            lines.push(`${plan.skipped.unresolved} rows could not be read and are skipped.`);
        }
        lines.push("Your current data stays - the import only adds.");
        return lines;
    }

    async function onOneMoneyChosen(event: Event): Promise<void> {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];
        if (!file) {
            return;
        }
        importing.value = true;
        try {
            const plan = await prepareOneMoneyImport(file);
            if (plan.transactions.length === 0) {
                ElMessage.info(
                    plan.skipped.alreadyImported > 0 ? "Everything in this file is already imported" : "No transactions found in the file",
                );
                return;
            }
            const agreed = await confirm({
                title: "Import from 1Money",
                lines: describePlan(plan),
                confirmText: `Add ${plan.transactions.length}`,
            });
            if (!agreed) {
                return;
            }
            applyImportPlan(plan);
            ElMessage.success(`Imported ${plan.transactions.length} transactions`);
        } catch (error) {
            if (error instanceof Error && error.message) {
                ElMessage.error(error.message);
            }
        } finally {
            importing.value = false;
            input.value = "";
        }
    }

    async function wipe(): Promise<void> {
        const agreed = await confirm({
            title: "Wipe data",
            lines: [
                "Delete every transaction, account and category from this browser?",
                "They can only be restored from a backup file.",
            ],
            confirmText: "Delete everything",
            danger: true,
        });
        if (!agreed) {
            return;
        }
        clearAll();
        window.location.reload();
    }
</script>

<template>
    <div class="settings">
        <PageHeader title="Settings" />

        <section class="ft-card">
            <h3 class="ft-section-title">General</h3>
            <el-form label-position="top" class="settings__form">
                <el-form-item label="Currency">
                    <el-select
                        :model-value="settings.state.currency"
                        filterable
                        allow-create
                        class="settings__control"
                        @update:model-value="(value: string) => settings.update({ currency: value })"
                    >
                        <el-option v-for="code in CURRENCIES" :key="code" :label="code" :value="code" />
                    </el-select>
                </el-form-item>

                <el-form-item label="Theme">
                    <el-segmented
                        :model-value="settings.state.theme"
                        :options="[
                            { label: 'Light', value: 'light' },
                            { label: 'Dark', value: 'dark' },
                            { label: 'System', value: 'auto' },
                        ]"
                        @update:model-value="(value: string) => settings.update({ theme: value as 'light' | 'dark' | 'auto' })"
                    />
                </el-form-item>

                <el-form-item label="Day the billing month starts on">
                    <el-input-number
                        :model-value="settings.state.monthStartDay"
                        :min="1"
                        :max="28"
                        controls-position="right"
                        @update:model-value="(value: number | undefined) => settings.update({ monthStartDay: value ?? 1 })"
                    />
                    <span class="ft-muted settings__hint"
                        >If your salary arrives on the 25th, set 25 - the reports will then be counted from it.</span
                    >
                </el-form-item>
            </el-form>
        </section>

        <section class="ft-card">
            <h3 class="ft-section-title">Data</h3>

            <p class="settings__note ft-muted">
                Everything is kept in this browser only, nothing goes to a server. Clearing the site data in your browser will erase the
                records - so make backups. A backup file from the 1Money app can be imported as well: its accounts and categories are
                matched to yours by name, and the transactions are added to what you already have.
            </p>

            <div class="settings__actions">
                <el-button type="primary" @click="downloadBackup">Download a backup (JSON)</el-button>
                <el-button @click="pickFile">Restore from a file</el-button>
                <el-button @click="downloadCsv">Export transactions to CSV</el-button>
                <el-button :loading="importing" @click="pickOneMoneyFile">Import from 1Money</el-button>
                <input ref="fileInput" type="file" accept="application/json,.json" hidden @change="onFileChosen" />
                <!-- No `accept` filter: the file 1Money hands out has no extension at all. -->
                <input ref="oneMoneyInput" type="file" hidden @change="onOneMoneyChosen" />
            </div>

            <dl class="settings__stats">
                <div>
                    <dt class="ft-muted">Transactions</dt>
                    <dd class="ft-amount">{{ stats.transactions }}</dd>
                </div>
                <div>
                    <dt class="ft-muted">Accounts</dt>
                    <dd class="ft-amount">{{ stats.accounts }}</dd>
                </div>
                <div>
                    <dt class="ft-muted">Groups</dt>
                    <dd class="ft-amount">{{ stats.groups }}</dd>
                </div>
                <div>
                    <dt class="ft-muted">Subcategories</dt>
                    <dd class="ft-amount">{{ stats.subcategories }}</dd>
                </div>
                <div>
                    <dt class="ft-muted">Rules</dt>
                    <dd class="ft-amount">{{ stats.recurring }}</dd>
                </div>
            </dl>

            <div class="settings__storage">
                <div class="settings__storage-line">
                    <span class="ft-muted">Used in browser storage</span>
                    <span class="ft-amount">{{ storageInfo.kb }} KB</span>
                </div>
                <el-progress :percentage="storageInfo.percent" :show-text="false" :stroke-width="6" />
                <span class="ft-muted settings__hint">The limit is about 5 MB - enough for tens of thousands of transactions.</span>
            </div>
        </section>

        <section class="ft-card">
            <h3 class="ft-section-title">Danger zone</h3>
            <el-button type="danger" plain @click="wipe">Delete all data</el-button>
        </section>

        <p class="settings__legal">
            <button type="button" class="settings__legal-link" @click="openPrivacyNotice">Privacy and terms</button>
        </p>
    </div>
</template>

<style scoped>
    .settings {
        display: flex;
        flex-direction: column;
        gap: 16px;
        max-width: 760px;
    }

    .settings__control {
        width: 100%;
        max-width: 240px;
    }

    .settings__legal {
        margin: 0;
        text-align: center;
    }

    .settings__legal-link {
        min-height: var(--ft-tap);
        padding: 0 8px;
        border: none;
        background: none;
        color: var(--ft-text-muted);
        font: inherit;
        font-size: 13px;
        cursor: pointer;
    }

    .settings__legal-link:hover {
        color: var(--ft-accent);
        text-decoration: underline;
    }

    .settings__hint {
        display: block;
        font-size: 12px;
        margin-top: 4px;
        line-height: 1.4;
    }

    .settings__note {
        font-size: 13px;
        line-height: 1.5;
        margin: 0 0 12px;
    }

    .settings__actions {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
    }

    /* On a phone the buttons are full width - easier to hit. */
    @media (max-width: 899px) {
        .settings__actions {
            flex-direction: column;
            align-items: stretch;
        }

        .settings__actions :deep(.el-button + .el-button) {
            margin-left: 0;
        }
    }

    .settings__stats {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
        gap: 10px;
        margin: 18px 0 14px;
    }

    .settings__stats div {
        display: flex;
        flex-direction: column;
        gap: 2px;
        padding: 10px 12px;
        border-radius: var(--ft-radius-sm);
        background: var(--ft-surface-muted);
    }

    .settings__stats dt {
        font-size: 12px;
        text-transform: uppercase;
        letter-spacing: 0.03em;
    }

    .settings__stats dd {
        margin: 0;
        font-size: 18px;
    }

    .settings__storage-line {
        display: flex;
        justify-content: space-between;
        font-size: 13px;
        margin-bottom: 6px;
    }
</style>
