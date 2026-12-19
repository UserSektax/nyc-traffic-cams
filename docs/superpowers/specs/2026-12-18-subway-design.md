# Subway in 5HECK MAPS — design

Approved by the user on 2026-12-18 ("yes merge it entirely and make sure the nier automata theme is consistent").

## Intent

Merge the separate Subway Board into this app: trains and streets in one place, every NYC subway and Staten Island
Railway stop, in this app's parchment-and-charcoal theme.

## The design

- **Subway** button in the top bar: saved stations, next trains each way, service alerts, the nearest traffic cameras.
- **Search** while in Subway: every station, by name, line or nearest first; tap one to save it.
- **Map**: a Subway switch (off at first) adds the lines, every stop and the moving trains under and over the camera pins.
- Theme: square frames with corner ticks, small spaced capitals, square line badges. Line colours are the MTA's, deepened
  a little where needed so every label keeps 4.5:1 contrast (this repo's theme rule).
- Cameras, lights, routes, saved lists and share links don't change. The old board address keeps working.

## Approaches

1. **Native views in this app, data from the existing Worker (chosen).** One map, one theme, one saved place.
2. The old board in a frame: quick, but two looks, two maps and no nearby cameras.
3. Reading the MTA feeds in the page: they can't be read from a web page directly, and the Worker already does it.
