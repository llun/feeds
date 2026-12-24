// How new content arrives: it eases in while what it replaces is already gone,
// so nothing waits for an animation. Played once, from a ref, when the element
// is mounted. A CSS animation would play again on content being read whenever
// its pane is shown again or the phone is rotated.
const EASING = 'cubic-bezier(0.2, 0, 0, 1)'

const matches = (query: string) => window.matchMedia(query).matches
const isPhone = () => matches('(max-width: 720px)')

const easeIn = (element: HTMLElement, from: string, duration: number) => {
  // Not even an empty first frame
  if (matches('(prefers-reduced-motion: reduce)')) return
  element.animate(
    [
      { opacity: 0, transform: from },
      { opacity: 1, transform: 'none' }
    ],
    { duration, easing: EASING }
  )
}

// An ancestor's data-entrance turns off the entrances inside it: "off", or
// "off-phone" after the browser's own back or forward, where a swipe has
// already moved the page.
const isOff = (element: HTMLElement) => {
  if (element.closest('[data-entrance="off"]')) return true
  return isPhone() && !!element.closest('[data-entrance="off-phone"]')
}

export const fadeIn = (element: HTMLElement | null) => {
  if (element && !isOff(element)) easeIn(element, 'none', 140)
}

// On a phone the pane itself moves, so what is in it only fades
export const riseIn = (element: HTMLElement | null) => {
  if (!element || isOff(element)) return
  easeIn(element, isPhone() ? 'none' : 'translateY(4px)', 160)
}

// Phones show one pane at a time; wider screens have nothing to move
export const slidePaneIn = (
  main: HTMLElement,
  direction: 'forward' | 'back'
) => {
  if (!isPhone()) return
  const pane = [...main.querySelectorAll<HTMLElement>('.fk-col')].find(
    (column) => column.offsetWidth > 0
  )
  if (!pane) return
  easeIn(pane, `translateX(${direction === 'back' ? -24 : 24}px)`, 200)
}
