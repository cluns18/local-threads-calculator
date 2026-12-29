/**
 * Mark the document when the calculator runs inside a store page's iframe.
 *
 * Every Local Threads page that carries the calculator used to pin the iframe to
 * a fixed height (760px on the homepage, a 780px min-height on the city and
 * service pages) while the card ran about 430-500px, and on phones the card was
 * 100vh, which inside a frame is the frame's own height, so long steps scrolled
 * inside the card. Framed, App.css (.is-embedded) now lets every step take its
 * own height, and utils/useReportHeight.js tells the page that height.
 */

export function isEmbedded() {
    try {
        return window.self !== window.top;
    } catch {
        // Cross-origin access to window.top throws, which only happens when we
        // are in fact framed.
        return true;
    }
}

export function initEmbedHeight() {
    if (typeof window === 'undefined' || !isEmbedded()) return;

    // Framed in a store page: the CSS under .is-embedded drops every 100vh height
    // and every inner scroll box, so the app is exactly as tall as the step on it.
    // Since 2026-12-29 the height goes to the page in the house resize message,
    // {type: 'resize', height, step, source: 'obg-quote'}, from utils/useReportHeight.js
    // (the page's obg-embed-fit snippet listens for it). The old 'lt-calc-height'
    // message had no listener on any Local Threads page, so it is gone.
    document.documentElement.classList.add('is-embedded');
}
