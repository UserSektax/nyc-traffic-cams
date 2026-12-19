# Traffic light colours from the cameras — design

Approved by the user ("Sounds good") on 2026-12-18, from the design proposed in chat.

## Intent

The user asked for a live feed of every NYC traffic light's colour (green / yellow / red). No public
feed exists: NYC DOT runs 13,543 signalised intersections but publishes no live states; the data is
licensed privately (Traffic Technology Services → carmakers) and the connected-vehicle pilot only
broadcast by short-range radio. The closest honest version: read the colour of signals that are
visible in NYC DOT's camera pictures. Purpose: watching the city, not timing lights while driving.

## Goals

- First, a test: on about 5 cameras, can the light's colour be read reliably from the 352×240
  pictures? If not, stop and report.
- A **Lights** filter listing cameras with a readable signal, starting with about 20 that face the
  camera clearly. Each tile shows a small square in the light's current colour, or gray for "can't tell".
- In the viewer: the same square next to "Live", plus the direction the light controls
  (e.g. "1 Ave northbound").
- On the map: those cameras' pins fill red / yellow / green.
- Labelled honestly: "Read from the camera picture, about 2 s behind".

## Non-goals / anti-goals

- Not all 13,543 lights; no scraping of private or bot-protected sources.
- Never presented as a substitute for the real light, and nothing that encourages use while driving.
- No change to anything else when the relay isn't set up: the feature stays off.

## Constraints

- NYC DOT's picture responses carry no `Access-Control-Allow-Origin` header (checked 2026-12-18), so
  a web page can show them but not read their pixels. Reading colours needs a small relay that
  passes the pictures through with that header: a free Cloudflare Worker the user creates (step-by-step
  instructions provided). It must only relay NYC DOT camera pictures, only for this app's site.
- Pictures arrive about every 2 s; a yellow (~3 s) can fall between pictures.
- Each camera's light is marked by hand once (position in the picture + the direction it controls).

## Approaches

Chosen in chat (the user approved the whole proposal): camera-based colour reading with a relay.
Considered and ruled out: a city feed (none public), the licensed data (not available to
individuals), reading colours without a relay (blocked by the browser), and a scheduled job on
GitHub (runs at most every few minutes: not live).

## Left to the builder

- How colours are classified (hue/brightness of the marked lamp areas), the "can't tell" threshold,
  the relay's exact code, square size and placement, which ~20 cameras.
