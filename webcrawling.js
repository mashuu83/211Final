const scrollScale = 0.04;

function scrollSlowly(distance) {
    window.scrollBy(0, distance * scrollScale);
}

window.addEventListener('wheel', (event) => {
    if (event.ctrlKey) return;

    event.preventDefault();
    const distance = event.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? event.deltaY * 16
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? event.deltaY * window.innerHeight
            : event.deltaY;
    scrollSlowly(distance);
}, { passive: false });

let previousTouchY = null;

window.addEventListener('touchstart', (event) => {
    previousTouchY = event.touches[0].clientY;
}, { passive: true });

window.addEventListener('touchmove', (event) => {
    if (previousTouchY === null) return;

    event.preventDefault();
    const touchY = event.touches[0].clientY;
    scrollSlowly(previousTouchY - touchY);
    previousTouchY = touchY;
}, { passive: false });

window.addEventListener('touchend', () => {
    previousTouchY = null;
});

window.addEventListener('keydown', (event) => {
    const keyDistances = {
        ArrowDown: 40,
        ArrowUp: -40,
        PageDown: window.innerHeight,
        PageUp: -window.innerHeight,
        Home: -window.scrollY,
        End: document.documentElement.scrollHeight - window.innerHeight - window.scrollY,
        ' ': event.shiftKey ? -window.innerHeight : window.innerHeight
    };
    const distance = keyDistances[event.key];
    if (distance === undefined) return;

    event.preventDefault();
    scrollSlowly(distance);
});