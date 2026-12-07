# 7day ICS Calendar (trnubo)

**Current source version:** 1.10.0. A configurable seven-day ICS calendar for Pebble watches.

This is a fork of [7day ICS Calendar](https://github.com/ericlmccormick/Pebble_7_day_ICS_Calendar) that lets you choose the proxy server that converts your calendars. Leave it blank to use the original Google Apps Script proxy, or point it at your own server so nothing goes to Google. It has its own UUID and display name, so it installs alongside the original app.

## Setup

Open the app's settings in the Pebble phone app and enter up to **three** ICS calendar URLs. Assign a color to each calendar and choose the event font size and 12/24-hour time format. Keep private calendar URLs secret: some contain access tokens. ICS URLs and the proxy URL stay on the phone and are never sent to the watch.

### Calendar server (proxy)

The phone doesn't parse ICS itself. For each configured calendar it asks a proxy server to fetch and convert the feed:

```
GET {proxy}?url={encodeURIComponent(icsUrl)}      (or &url= if the proxy URL already has a query string)
```

- One request per calendar (up to three), one after another, with a 15-second timeout each.
- No custom headers, body or credentials. Put any access token in the proxy URL or the ICS URL itself.
- Success is HTTP 200 with a JSON array of events. Anything else counts as a failure for that calendar, and the app shows that calendar's last cached events, with a `Stale: N` notice on the watch.

Each event is an object such as:

```json
{"title": "Team sync", "timestampMs": 1765180800000, "endTimestampMs": 1765184400000,
 "isAllDay": false, "location": "Room 4", "description": "…", "organizer": "…",
 "url": "…", "status": "CONFIRMED", "categories": ["Work"]}
```

`timestampMs` is required (milliseconds since the epoch). Everything else is optional. All-day events that start at 00:00 UTC are moved to local midnight on the phone. See the server spec for the full contract.

**Default server.** With Settings > Advanced > Proxy URL left blank, the app uses the original upstream Google Apps Script proxy (`DEFAULT_PROXY_URL` in [`src/pkjs/defaults.js`](src/pkjs/defaults.js)), exactly like the original app. That proxy receives your ICS URLs.

**Custom proxy.** The Advanced section is collapsed by default: tap **Show advanced settings**. It opens automatically when a custom proxy is already set. Enter an `https://` URL under Proxy URL. Invalid values (not `https://`, no host, or containing a `#fragment`) are rejected, the previous value is kept, and the watch shows `Bad proxy URL`. Changing the proxy clears the cached events so data from the old server isn't shown as stale data from the new one.

### Permissions

`package.json` declares `Internet` **without** a domain list, plus the optional `LocalNetwork`, so the proxy can be chosen at runtime. **Confirmed working on a real device (December 2026):** with these permissions granted, a custom proxy on a domain not named in the build, including a self-hosted calendar server, loads events without problems.

The phone log shows what the platform reports for the proxy host: `JS: Permission Internet/<host>: granted|prompt|denied`. If the answer is `denied`, or a custom proxy returns no HTTP response, the watch keeps its last events and shows `Proxy not permitted`.

If a future Pebble app release starts requiring a domain list (the permissions system is marked experimental), add `"parameters": {"domains": [...]}` to the `Internet` entry. `tools/add-proxy-domains.js` (driven by the `PROXY_EXTRA_DOMAINS` repository variable in CI) then adds further domains at build time. It does nothing while there is no list.

**iOS:** if requests fail with no response (status 0), check that the Pebble app has Local Network access in Settings > Privacy & Security > Local Network.

### Diagnosing sync problems

The phone logs (`pebble logs`) include one `JS: Using proxy host <host> (default|custom)` line per sync and `JS: Calendar N failed: <reason>` for each failed calendar. They show only the proxy host, never full URLs or tokens.

## Testing and building

Run `npm test` for UTF-8, multiple-calendar, all-day, Auto theme, proxy/settings and settings-page checks. The [PBW workflow](.github/workflows/direct-pbw.yml) runs the tests and builds the native Pebble app. `package.json` is authoritative for the release number and supported platforms (Aplite, Basalt, Chalk, Diorite, Emery).

## Support

When reporting a feed parsing bug, redact sensitive URLs and private event information. Upstream author: https://ko-fi.com/ericmccormick
