# Automata theme — design

Approved by the user ("Yes go ahead") on 2026-12-18, from the design proposed in chat.

## Intent

The user asked to "make it nicer, automata themed". Reading confirmed with them: the look of
NieR:Automata's menus — warm parchment and charcoal, thin lines, square markers, small spaced-out
capital labels. It replaces the current dark subway-sign look across the whole app.

## Goals

- An original theme **in that spirit**: no game names, logos, emblems, characters, fonts or music.
- Same features, same layouts (phone, landscape, desktop), same 44 px touch targets.
- Readable: every text colour pairing at least 4.5:1, control borders at least 3:1.

## Non-goals / anti-goals

- No new features, no change in behaviour, no new downloads (no web fonts, no images).
- Not a dark-mode toggle: one theme.
- Home-screen icons stay as they are (they're pictures, not part of the page style).
- Never put anything on top of the YouTube player (its rules forbid overlays).

## Approaches

1. **Restyle in place (chosen — builder's call, the user handed over the how).** The page's colours
   live in one set of variables at the top of `index.html`; change those and restyle the rules that
   hard-code dark colours. One file, nothing new to load.
2. A second stylesheet with a light/dark switch — more to build and test, and nobody asked for a switch.
3. Decorative images or a web font for the look — slower on phones and against "no new downloads".

## The design (as approved)

- **Colours:** parchment `#d8d2bb` page with a faint 24 px grid; panels `#cdc7ad`; fields `#e4dfca`;
  charcoal ink `#3b3830`; secondary text `#524e43`; borders `#6f6a5c`; one muted red `#8a2e1f` for
  live/offline/VIDEO tags, messages and streams. `color-scheme: light`.
- **Type:** the existing Helvetica stack. Labels, buttons, filters and the title in small spaced
  capitals (CSS `text-transform`, so the page text itself doesn't change); camera names in normal case.
- **Buttons and filters:** square-edged. Selected (pressed/expanded) = solid charcoal with parchment
  text and a small ▪ marker in front.
- **Header:** parchment panel under a double charcoal rule; title in spaced capitals after a ▪.
- **Camera tiles:** a thin frame with charcoal corner ticks; the name sits on a parchment strip
  under the photo (no longer over it). Borough badges become squares: charcoal with parchment
  letters; streams' badge red.
- **Viewer:** parchment frame, photo on black. Opening a camera (or stepping to another) runs a
  short scan line across the photo once — never on streams, and not with reduced motion.
- **Map:** Esri light-gray tiles tinted to parchment; square charcoal pins, red pins for streams;
  "you" stays a blue dot; route line in red; parchment tooltips.
- **Phone status bar:** the home-screen app keeps its translucent status bar, so the strip behind
  it (the header's top safe area) is charcoal and its white text stays readable. The viewer never
  goes under the status bar (changed in final review: a charcoal strip there showed as a dark band
  whenever the viewer sat mid-screen).
  `theme-color` and the manifest colours become parchment.

## Left to the builder

- Exact sizes of ticks, markers and the scan animation; hover states; borough letters' size.
- Preview: screenshots of the themed app (phone, viewer, map, desktop) sent to the user before it
  goes live (builder's call — more faithful than a separate mock page).
