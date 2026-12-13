<script setup lang="ts">
    import { ref, watch } from "vue";

    import { noticeOpen } from "@/composables/usePrivacyNotice";
    import { useLightDismiss } from "@/composables/useLightDismiss";

    /**
     * What the app does with the data, and on what terms it is offered. Mounted once in App.vue
     * and opened from the sidebar and from the bottom of Settings.
     *
     * A native `<dialog>` for the same reasons as the confirmation: the top layer puts it above
     * every sheet whatever their z-index, the page behind goes inert, the focus stays inside and
     * Esc and the back gesture close it.
     */
    const root = ref<HTMLDialogElement | null>(null);
    const body = ref<HTMLElement | null>(null);

    watch(
        noticeOpen,
        (open) => {
            const dialog = root.value;
            if (dialog === null) {
                return;
            }
            if (open && !dialog.open) {
                dialog.showModal();
                // Opening it a second time must start at the top again: the scroll position of
                // the text survives the close.
                if (body.value !== null) {
                    body.value.scrollTop = 0;
                }
            } else if (!open && dialog.open) {
                dialog.close();
            }
        },
        { flush: "post" },
    );

    useLightDismiss(root);
</script>

<template>
    <dialog ref="root" class="notice" closedby="any" aria-labelledby="notice-title" @close="noticeOpen = false">
        <h1 id="notice-title" class="notice__title">Privacy and terms</h1>

        <!--
            `autofocus` on the text rather than on Close: `showModal()` scrolls whatever it
            focuses into view, and with the button at the end that opened the notice a third of
            the way down, past the first section. Being focusable also lets the arrow keys
            scroll the text, which a plain `overflow` box does not allow.
        -->
        <div ref="body" class="notice__body" tabindex="0" autofocus>
            <section>
                <h2 class="notice__heading">Where the records live</h2>
                <p class="notice__line">
                    Everything you type stays in this browser's local storage. There is no server, no account and no sign-up, and nothing
                    is sent anywhere. Open the app on another device and it starts empty - the JSON export in Settings is how the records
                    travel.
                </p>
            </section>

            <section>
                <h2 class="notice__heading">No cookies, no profiling</h2>
                <p class="notice__line">
                    The app sets no cookie and no identifier, shows no advertising and builds no profile. One third-party script does run:
                    Cloudflare Web Analytics, a plain visit counter. It records that a page was opened, which site the visit came from, the
                    browser and a rough country. It writes nothing into this browser and does not follow anyone from one visit to the next.
                    Everything else - the charts, the icons, the SQLite reader for 1Money backups - is shipped inside the build and loads
                    from this same site.
                </p>
            </section>

            <section>
                <h2 class="notice__heading">Hosting</h2>
                <p class="notice__line">
                    The site is served by GitHub Pages. GitHub's servers see the IP address of every visitor and keep it in their logs, the
                    way any web server does. That is GitHub's own processing, described in their privacy statement; neither the app nor its
                    author ever receives it.
                </p>
            </section>

            <section>
                <h2 class="notice__heading">Backups are yours</h2>
                <p class="notice__line">
                    Local storage is not permanent. Clearing the site data in the browser wipes the records, and Safari on iOS drops them
                    after seven days without a visit unless the app has been installed to the home screen. Download a JSON backup regularly:
                    it is the only other copy there is.
                </p>
            </section>

            <section>
                <h2 class="notice__heading">No warranty</h2>
                <p class="notice__line">
                    The app is free and offered as is, under the MIT licence, without warranty of any kind. It gives no financial advice and
                    may hold mistakes - check the numbers before you act on them.
                </p>
            </section>
        </div>

        <form method="dialog" class="notice__actions">
            <button type="submit" class="notice__button">Close</button>
        </form>
    </dialog>
</template>

<style scoped>
    .notice {
        width: min(520px, calc(100vw - 32px));
        /* Tall enough to read in, short enough that the Close button is never off the screen. */
        max-height: 84dvh;
        padding: 0;
        border: 1px solid var(--ft-border);
        border-radius: var(--ft-radius);
        background: var(--ft-surface);
        color: var(--ft-text);
        box-shadow: 0 20px 60px rgba(0, 0, 0, 0.28);
        overflow: hidden;
    }

    /*
     * The layout is tied to `[open]` on purpose. A bare `display: flex` on the dialog overrides
     * the browser's own `dialog:not([open]) { display: none }`, and the notice then sits in the
     * page the whole time: visible before anyone asks for it, outside the top layer so the
     * controls behind it paint straight over it, and still there after `close()` - which looks
     * exactly like a Close button that does nothing.
     */
    .notice[open] {
        /* The dialog itself does not scroll - the body in the middle does, between the fixed
           title and the fixed button. */
        display: flex;
        flex-direction: column;
    }

    .notice::backdrop {
        background: rgba(8, 10, 14, 0.45);
        /* `::backdrop` is not a scroll container by default and would ignore the containment,
           so it is made one first - otherwise a scroll over the dimmed area moves the page. */
        overflow: hidden;
        overscroll-behavior: contain;
    }

    .notice__title {
        margin: 0;
        padding: 18px 20px 12px;
        font-size: 17px;
        font-weight: 600;
    }

    .notice__body {
        display: flex;
        flex-direction: column;
        gap: 16px;
        padding: 0 20px 4px;
        overflow-y: auto;
        /* Reaching the end of the text must not carry the scroll on into the page behind. */
        overscroll-behavior: contain;
    }

    .notice__body:focus-visible {
        outline: 2px solid var(--ft-accent);
        outline-offset: -2px;
    }

    .notice__heading {
        margin: 0 0 4px;
        font-size: 13px;
        font-weight: 600;
    }

    .notice__line {
        margin: 0;
        color: var(--ft-text-secondary);
        font-size: 14px;
        line-height: 1.5;
        text-wrap: pretty;
    }

    .notice__actions {
        display: flex;
        justify-content: flex-end;
        padding: 14px 20px 16px;
        border-top: 1px solid var(--ft-border);
    }

    .notice__button {
        min-height: var(--ft-tap);
        padding: 0 20px;
        border: 1px solid transparent;
        border-radius: var(--ft-radius-sm);
        background: var(--ft-accent);
        color: #fff;
        font: inherit;
        font-weight: 500;
        cursor: pointer;
    }

    .notice__button:hover {
        background: color-mix(in srgb, var(--ft-accent) 85%, #000);
    }
</style>
