import { ref } from "vue";

/**
 * The privacy and terms notice.
 *
 * A module-level flag rather than props: the dialog is mounted once in `App.vue`, while the
 * links that open it sit in the sidebar and at the bottom of Settings, nowhere near it.
 */
export const noticeOpen = ref(false);

export function openPrivacyNotice(): void {
    noticeOpen.value = true;
}
