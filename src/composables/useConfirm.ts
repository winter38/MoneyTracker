import { ref } from "vue";

/**
 * The one confirmation dialog of the app, asked for from anywhere.
 *
 * `ConfirmDialog` renders the request; this module only holds which one is pending and the
 * promise waiting on the answer. A single shared dialog rather than one per call site: the
 * native `<dialog>` lives in the top layer, where the only thing that decides what covers what
 * is the order the dialogs were opened in, so there is nothing to be gained from several.
 *
 * `confirm` resolves with the answer instead of rejecting on "no". A cancel is not a failure,
 * and the call sites that also catch real errors (restoring a backup, reading a 1Money file)
 * used to tell the two apart by the type of what was thrown.
 */
export interface ConfirmOptions {
    title: string;
    /** The body, one paragraph per entry. Plain text - nothing here is parsed as markup. */
    lines: string[];
    confirmText?: string;
    cancelText?: string;
    /** A destructive action: the confirm button turns red and the focus starts on Cancel. */
    danger?: boolean;
}

export type ConfirmRequest = Required<ConfirmOptions>;

/** The request on screen, or null. Read by `ConfirmDialog`, written only through this module. */
export const pendingConfirm = ref<ConfirmRequest | null>(null);

let settle: ((confirmed: boolean) => void) | null = null;

/** Asks the question and resolves true when the user agrees. */
export function confirm(options: ConfirmOptions): Promise<boolean> {
    if (pendingConfirm.value !== null) {
        // One at a time: `showModal()` on an open dialog throws, and a second tap on a delete
        // button must not stack a second question on the first.
        return Promise.resolve(false);
    }

    pendingConfirm.value = {
        title: options.title,
        lines: options.lines,
        confirmText: options.confirmText ?? "OK",
        cancelText: options.cancelText ?? "Cancel",
        danger: options.danger ?? false,
    };

    return new Promise<boolean>((resolve) => {
        settle = resolve;
    });
}

/** Called by `ConfirmDialog` once the dialog has closed, with what the user chose. */
export function resolveConfirm(confirmed: boolean): void {
    const resolve = settle;
    settle = null;
    pendingConfirm.value = null;
    resolve?.(confirmed);
}
