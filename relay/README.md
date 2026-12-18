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
