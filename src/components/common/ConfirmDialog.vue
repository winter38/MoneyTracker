<script setup lang="ts">
    import { onMounted, ref, watch } from "vue";

    import { pendingConfirm, resolveConfirm } from "@/composables/useConfirm";

    /**
     * The confirmation dialog, mounted once in App.vue and driven by `useConfirm`.
     *
     * A native `<dialog>` opened with `showModal()`, which is what makes the question reliable
     * on a phone: the browser puts it in the top layer, above the sheets whatever their
     * z-index, makes the page behind it inert, keeps the focus inside, hands the focus back to
     * the button that asked, and closes on Esc and on the Android back gesture. None of that
     * is written here, and none of it has to be.
     */
    const root = ref<HTMLDialogElement | null>(null);

    /**
     * `flush: "post"` so the title and the body of the new request are in the DOM before the
     * dialog opens - `showModal()` moves the focus to the `autofocus` button, which has to be
     * the one belonging to this question.
     */
    watch(
        pendingConfirm,
        (request) => {
            const dialog = root.value;
            if (dialog === null) {
                return;
            }
            if (request === null) {
                dialog.close();
            } else if (!dialog.open) {
                dialog.showModal();
            }
        },
        { flush: "post" },
    );

    /**
     * The buttons submit a `method="dialog"` form, so the browser closes the dialog and puts
     * the pressed button's value in `returnValue`. Esc, the back gesture and a tap on the
     * backdrop close it without one, which reads as "no".
     *
     * `returnValue` is cleared afterwards: browsers differ on whether a close without a value
     * resets it, and a leftover "confirm" would answer the next question by itself.
     */
    function onClose(): void {
        const dialog = root.value;
        const confirmed = dialog?.returnValue === "confirm";
        if (dialog !== null) {
            dialog.returnValue = "";
        }
        resolveConfirm(confirmed);
    }

    /**
     * Light dismiss where `closedby` is missing (Safari). Esc and the back gesture work without
     * it, so this only restores the tap on the backdrop, which the sheets of this app allow too.
     *
     * The pointer position is tested rather than the event target: the dialog is also the target
     * for its own padding, so a target check would close it on a click inside the box. Press and
     * release both have to land outside, so selecting text and letting go over the backdrop does
     * not count as a dismissal.
     */
    onMounted(() => {
        const dialog = root.value;
        if (dialog === null || "closedBy" in HTMLDialogElement.prototype) {
            return;
        }

        const outside = (event: PointerEvent): boolean => {
            const box = dialog.getBoundingClientRect();
            return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
        };

        let pressedOutside = false;
        dialog.addEventListener("pointerdown", (event) => (pressedOutside = outside(event)));
        dialog.addEventListener("pointerup", (event) => {
            if (pressedOutside && outside(event)) {
                dialog.close();
            }
        });
    });
</script>

<template>
    <dialog ref="root" class="confirm" closedby="any" aria-labelledby="confirm-title" @close="onClose">
        <form method="dialog" class="confirm__form">
            <h1 id="confirm-title" class="confirm__title">{{ pendingConfirm?.title }}</h1>

            <p v-for="(line, index) in pendingConfirm?.lines ?? []" :key="index" class="confirm__line">{{ line }}</p>

            <div class="confirm__actions">
                <!-- On a destructive question the focus starts on the safe answer. -->
                <button type="submit" value="cancel" class="confirm__button" :autofocus="pendingConfirm?.danger">
                    {{ pendingConfirm?.cancelText }}
                </button>
                <button
                    type="submit"
                    value="confirm"
                    class="confirm__button confirm__button--primary"
                    :class="{ 'confirm__button--danger': pendingConfirm?.danger }"
                    :autofocus="pendingConfirm !== null && !pendingConfirm.danger"
                >
                    {{ pendingConfirm?.confirmText }}
                </button>
            </div>
        </form>
    </dialog>
</template>

<style scoped>
    .confirm {
        width: min(420px, calc(100vw - 32px));
        max-height: 80dvh;
        padding: 0;
        border: 1px solid var(--ft-border);
        border-radius: var(--ft-radius);
        background: var(--ft-surface);
        color: var(--ft-text);
        box-shadow: 0 20px 60px rgba(0, 0, 0, 0.28);
        /* Scrolling a long body must not carry on into the page underneath once it runs out. */
        overscroll-behavior: contain;
    }

    .confirm::backdrop {
        background: rgba(8, 10, 14, 0.45);
        /*
            `::backdrop` is not a scroll container by default and would ignore the containment,
            so it is made one first. Without this pair, scrolling over the dimmed area scrolls
            the page behind the dialog.
        */
        overflow: hidden;
        overscroll-behavior: contain;
    }

    .confirm__form {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 18px 18px 14px;
    }

    .confirm__title {
        margin: 0;
        font-size: 17px;
        font-weight: 600;
    }

    .confirm__line {
        margin: 0;
        color: var(--ft-text-secondary);
        font-size: 14px;
        line-height: 1.45;
        text-wrap: pretty;
    }

    .confirm__actions {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
        margin-top: 6px;
    }

    .confirm__button {
        min-height: var(--ft-tap);
        padding: 0 18px;
        border: 1px solid var(--ft-border);
        border-radius: var(--ft-radius-sm);
        background: var(--ft-surface);
        color: var(--ft-text);
        font: inherit;
        font-weight: 500;
        cursor: pointer;
    }

    .confirm__button:hover {
        background: var(--ft-surface-muted);
    }

    .confirm__button--primary {
        border-color: transparent;
        background: var(--ft-accent);
        color: #fff;
    }

    .confirm__button--primary:hover {
        background: color-mix(in srgb, var(--ft-accent) 85%, #000);
    }

    .confirm__button--danger {
        background: var(--ft-expense);
    }

    .confirm__button--danger:hover {
        background: color-mix(in srgb, var(--ft-expense) 85%, #000);
    }
</style>
