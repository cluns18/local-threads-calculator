import { useEffect } from 'react';

// Tell the host page how tall the current step really is, so the iframe can
// match it and nothing ever scrolls inside the frame. The house protocol,
// copied from cluns18/az-hot-tees-quote-request src/utils/useReportHeight.js:
// {type: 'resize', height, step, source: 'obg-quote'}.
//
// One change from AZ. AZ reports on phones only and sends {reset: true} at
// 768px and up, because its desktop layout is built for a fixed frame. This
// calculator's steps run from about 250px (the first question) to over 800px
// (a 97-color hat list opened, the final quote), so any fixed desktop frame
// either clips a step or leaves a void under it. The 2026-12-04 embed walk
// measured 123px of dead frame on both desktops. So it reports at every width.
//
// The height is measured from the step's own content ([data-slide] is
// height:auto at every width), never from the viewport, so it cannot echo the
// iframe's height back and grow the frame in a loop.
export default function useReportHeight(step) {
    useEffect(() => {
        if (window.parent === window) return undefined;

        let last = 0;
        let frame = 0;

        const send = (force) => {
            frame = 0;
            const slides = document.querySelectorAll('[data-slide]');
            let h = 0;
            slides.forEach((el) => { h = Math.max(h, Math.ceil(el.getBoundingClientRect().height)); });
            if (!h || (h === last && force !== true)) return;
            last = h;
            window.parent.postMessage({ type: 'resize', height: h, step, source: 'obg-quote' }, '*');
        };
        const schedule = () => { if (!frame) frame = requestAnimationFrame(send); };

        const ro = 'ResizeObserver' in window ? new ResizeObserver(schedule) : null;
        const observe = () => {
            if (!ro) return;
            ro.disconnect();
            document.querySelectorAll('[data-slide]').forEach((el) => ro.observe(el));
            schedule();
        };
        const mo = new MutationObserver(observe);
        mo.observe(document.getElementById('root'), { childList: true, subtree: true });
        window.addEventListener('resize', schedule);
        observe();
        // The host's listener can attach after our first message; say it again.
        const t1 = setTimeout(() => send(true), 700);
        const t2 = setTimeout(() => send(true), 2000);
        window.addEventListener('load', schedule);
        // Web fonts can change line breaks after first paint.
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(schedule);

        return () => {
            mo.disconnect();
            if (ro) ro.disconnect();
            window.removeEventListener('resize', schedule);
            window.removeEventListener('load', schedule);
            clearTimeout(t1);
            clearTimeout(t2);
            if (frame) cancelAnimationFrame(frame);
        };
    }, [step]);
}
