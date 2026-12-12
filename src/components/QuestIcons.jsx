// Small inline SVG icons for the quest pop-up, drawn like the ones in Icons.jsx (24px grid,
// currentColor strokes). Kept here so the shared icon file stays untouched.
const base = {
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
}

const make = (children, extra) =>
  function Icon({ size, ...props }) {
    return (
      <svg {...base} {...extra} {...(size ? { width: size, height: size } : {})} {...props}>
        {children}
      </svg>
    )
  }

// A star in a ring: the quest marker on the pill.
export const IconQuest = make(
  <>
    <path d="M12 3.2l2.5 5.1 5.6.8-4.05 3.95.95 5.55L12 16l-5 2.6.95-5.55L3.9 9.1l5.6-.8z" />
  </>,
)

export const IconChevronDown = make(<path d="M6 9.5l6 6 6-6" />, { strokeWidth: 2.2 })

export const IconVideoCam = make(
  <>
    <rect x="2.5" y="6" width="13" height="12" rx="2.5" />
    <path d="M15.5 10.5l6-3.5v10l-6-3.5z" />
  </>,
)

// Two arrows chasing each other: switch between the front and the back camera.
export const IconFlipCamera = make(
  <>
    <path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5" />
    <path d="M20 4v4.5h-4.5" />
    <path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.5" />
    <path d="M4 20v-4.5h4.5" />
  </>,
)

export const IconImages = make(
  <>
    <rect x="3" y="5" width="18" height="14" rx="2.5" />
    <circle cx="8.5" cy="10" r="1.6" />
    <path d="M21 16l-5-5-8 8" />
  </>,
)
