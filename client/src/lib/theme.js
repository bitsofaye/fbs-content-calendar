import { useEffect } from 'react';

// The FBS brand colour. Its own calendar keeps the exact hand-picked FBS palette from index.css.
export const FBS_COLOR = '#921259';

const mix = (hex, other, pct) => `color-mix(in srgb, ${hex} ${pct}%, ${other})`;
export const isHex = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

/** Relative luminance (0 = black, 1 = white) of a #rrggbb colour. */
export function luminance(hex) {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const DARK_TEXT = '#1a1016';
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** Dark or white text, whichever has more contrast on the given background colour. */
export const textOn = (hex) =>
  isHex(hex) && contrast(luminance(hex), luminance(DARK_TEXT)) > contrast(luminance(hex), 1) ? DARK_TEXT : '#ffffff';

/** `pct`% of colour a mixed with colour b, as #rrggbb (so its contrast can be checked here). */
function mixHex(a, b, pct) {
  const ch = (h, i) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round((ch(a, i) * pct + ch(b, i) * (100 - pct)) / 100).toString(16).padStart(2, '0')).join('')}`;
}

/** The colour, darkened just enough that its luminance is at most `max` (0.175 ≈ 4.7:1 against white). */
export function deepen(hex, max) {
  for (let pct = 100; pct > 0; pct -= 2) {
    const c = mixHex(hex, '#000000', pct);
    if (luminance(c) <= max) return c;
  }
  return '#000000';
}

/**
 * A full set of day-mode theme shades worked out from a client's colours.
 * The main colour gives the tints, links and deep shades; the optional second colour gives the
 * accents (badges, focus rings, highlights). Very light colours are deepened so text stays readable.
 */
export function paletteFrom(hex, second) {
  // the client colour as text / behind white text: darkened only as much as needed to stay readable
  // (a mid blue, green or yellow would otherwise be too faint on white)
  const main = deepen(hex, 0.175);
  const accent = isHex(second) ? second : null;
  return {
    '--color-brand-50': mix(hex, 'white', 7), // soft tint: hovers, unselected pills
    '--color-brand-100': mix(hex, 'white', 14), // tint: highlights
    '--color-brand-200': mix(hex, 'white', 28), // soft borders
    '--color-brand-500': accentOf(hex, second), // accent: focus rings, badges (2nd colour when set)
    '--color-brand-600': main, // the client colour itself: links, today, accents
    '--color-brand-700': deepen(mixHex(hex, '#000000', 70), 0.085), // deep shade: headings, active menu item, selected tabs
    '--color-brand-800': deepen(mixHex(hex, '#000000', 55), 0.075), // deeper: button gradient end
    '--color-brand-900': deepen(mixHex(hex, '#000000', 42), 0.05), // darkest: thin line beside the active menu item
    '--color-accent': accentOf(hex, second),
    '--color-canvas': mix(hex, 'white', 3), // page background: a very light wash of the client colour
  };
}

/** The accent: the second colour when set, otherwise a lighter tint of the main colour. */
const accentOf = (hex, second) => (isHex(second) ? second : mixHex(hex, '#ffffff', 82));

const STYLE_ID = 'cc-client-brand';

/**
 * Colours the whole app in a client's brand colours while their login is used.
 * Day mode gets the shades above; night mode works its shades out from --brand-base and
 * --brand-accent (see index.css). FBS (and pages that belong to no client) use the FBS palette.
 */
export function useBrandTheme(color, secondColor) {
  const key = isHex(color) && color.toLowerCase() !== FBS_COLOR ? color.toLowerCase() : null;
  const second = key && isHex(secondColor) ? secondColor.toLowerCase() : null;
  useEffect(() => {
    document.getElementById(STYLE_ID)?.remove();
    if (!key) return undefined;
    const day = Object.entries(paletteFrom(key, second)).map(([k, v]) => `${k}: ${v};`).join(' ');
    // when the accent is light, white text on it (badges) switches to dark
    const accentText = textOn(accentOf(key, second));
    const el = document.createElement('style');
    el.id = STYLE_ID;
    el.textContent =
      `:root { --brand-base: ${key}; --brand-accent: ${second || key}; } :root:not(.dark) { ${day} }` +
      (accentText !== '#ffffff' ? ` :root:not(.dark) .bg-brand-500.text-white, :root:not(.dark) .bg-brand-500 .text-white { color: ${accentText}; }` : '');
    document.head.appendChild(el);
    return () => el.remove();
  }, [key, second]);
}
