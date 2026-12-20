# Lights relay

The app reads traffic light colours from NYC DOT's camera pictures. A web page can show those pictures but
can't read their pixels, because NYC DOT sends them without a CORS header. `worker.js` is a tiny
[Cloudflare Worker](https://developers.cloudflare.com/workers/) that fetches one camera picture and hands it
to the app with that header.

It serves nothing else:

- only `GET /<camera id>`;
- only to `https://usersektax.github.io` (and `http://localhost:8000`, for `server.py`);
- only from `https://webcams.nyctmc.org/api/cameras/<id>/image`.

It stores nothing. Without a relay address in `lights.js`, the Lights feature is simply off.

## Set it up (about 5 minutes, works from a phone)

1. Sign up for a free account at [dash.cloudflare.com](https://dash.cloudflare.com/sign-up). No card needed.
2. Go to **Workers & Pages** → **Create** → **Create Worker** (the "Hello World" one). Name it `nyc-lights-relay` and tap **Deploy**.
3. Tap **Edit code**, replace everything with the contents of [`worker.js`](worker.js), and tap **Deploy**.
4. Copy the Worker's address, `https://nyc-lights-relay.<your-name>.workers.dev`, into `lights.js` as `relay` (no slash at the end):

   ```js
   window.NYC_LIGHTS = {checked: '…', relay: 'https://nyc-lights-relay.<your-name>.workers.dev', lights: [ … ]};
   ```

5. Commit `lights.js`. Once GitHub Pages rebuilds, a **Lights** chip appears in Search.

If you run the app from your own fork or address, add that address to `ORIGINS` at the top of `worker.js` and deploy again.

## Free limits

Cloudflare's free plan allows 100,000 requests a day. The viewer reads its camera every 2 seconds (1,800 an
hour), and the grid and map read the light cameras on screen every 4 seconds or slower, depending on
Refresh. Nothing is read when Refresh is Paused or the app isn't on screen.

Past the daily limit, Cloudflare refuses requests until the next day: the lights go gray, the pictures keep
working, and nothing is charged.

## Test it

```sh
node --test relay/*.test.mjs   # the Worker's rules, with NYC DOT stubbed; no Cloudflare account needed
```

# Alerts Worker

`alerts-worker.js` gathers what's disrupting New York for the map's **Alerts** layer and keeps the last 24 hours for
the replay slider. A cron trigger runs it every 5 minutes; the app reads `GET /now` and `GET /history`. It stores one
list in a KV namespace (plus the street crossings it has looked up), and nothing about the people using the app.

Sources: Notify NYC's notices, NYC permitted events that close streets, National Weather Service warnings and, when a
key is set, 511NY. Notices name streets ("Broadway between West 125 Street and West 129 Street"), so the Worker finds
where those streets meet on NYC's street centerline (NYC Open Data) and remembers the answer.

## Set it up

1. In Cloudflare, **Workers & Pages** → **Create** → **Create Worker**, name it `nyc-alerts`, deploy, then **Edit code**,
   paste [`alerts-worker.js`](alerts-worker.js) and deploy.
2. **Storage & Databases** → **KV** → create a namespace `nyc-alerts`. In the Worker's **Settings** → **Bindings**, add it
   as a KV namespace binding named `ALERTS`.
3. In the Worker's **Settings** → **Trigger events**, add a cron trigger `*/5 * * * *`.
4. Put the Worker's address in `alerts.js` as `RELAY`.

### 511NY traffic incidents (optional)

511NY needs a free developer key: sign up at [511ny.org/developers](https://511ny.org/developers), then add it in the
Worker's **Settings** → **Variables and Secrets** as a secret named `NY511_KEY`. Crashes, closures and roadwork in the
five boroughs then show as bubbles too. Without it, `/now` lists `511ny` as `no key set` and everything else works.

## Free limits

One cron run every 5 minutes is 288 runs and about 300 KV writes a day, well inside the free plan. Each run looks up
at most 30 new street crossings; the rest wait for the next run.

## Test it

```sh
node --test relay/*.test.mjs   # the Worker's rules, with every service stubbed
```

# Planes Worker

[`planes-worker.js`](planes-worker.js) hands the app's **Planes** switch the aircraft over New York right now. The free
ADS-B feeds ([adsb.lol](https://adsb.lol), with [adsb.fi](https://adsb.fi) as a backup) don't let a web page on another
site read them, so the app asks this Worker, which adds the header, trims each plane to what the map shows, and shares one
answer among everyone for 4 seconds. It answers only the app's own site and `server.py`, and stores nothing.

## Set it up

1. In Cloudflare, **Workers & Pages** → **Create** → **Create Worker**, name it `nyc-planes`, deploy, then **Edit code**,
   paste [`planes-worker.js`](planes-worker.js) and deploy. No storage, secrets or cron needed.
2. Put the Worker's address in `planes.js` as `RELAY`.

The free plan allows 100,000 requests a day: each phone with Planes on asks every 5 seconds while the map is open, about
720 an hour.

