import { onMounted, type Ref } from "vue";

/**
 * A tap on the backdrop closes the dialog, in browsers that lack `closedby="any"` (Safari).
 *
 * Esc and the Android back gesture work on a modal `<dialog>` without any help, so this only
 * restores the backdrop tap, which the hand-built sheets of this app allow too. Where the
 * attribute is supported the browser does it, and this attaches nothing.
 *
 * The pointer position is tested rather than the event target: the dialog is also the target
 * for its own padding, so a target check would close it on a click inside the box. Press and
 * release both have to land outside, so selecting text and letting go over the backdrop does
 * not count as a dismissal.
 */
export function useLightDismiss(dialog: Ref<HTMLDialogElement | null>): void {
    onMounted(() => {
        const element = dialog.value;
        if (element === null || "closedBy" in HTMLDialogElement.prototype) {
            return;
        }

        const outside = (event: PointerEvent): boolean => {
            const box = element.getBoundingClientRect();
            return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
        };

        let pressedOutside = false;
        element.addEventListener("pointerdown", (event) => (pressedOutside = outside(event)));
        element.addEventListener("pointerup", (event) => {
            if (pressedOutside && outside(event)) {
                element.close();
            }
        });
    });
}
