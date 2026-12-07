// Shared defaults for the phone-side code and the Clay settings page.
//
// DEFAULT_PROXY_URL is the calendar server used when Settings > Advanced >
// Proxy URL is blank. package.json declares Internet without a domain list so
// a proxy can be chosen at runtime. If you add a "domains" list there, it
// must include this host (tests/proxy.test.js checks this).
//
// Placeholder: set your server in Settings > Advanced > Proxy URL.
module.exports = {
  DEFAULT_PROXY_URL: 'https://calendar.example.com/pebble/events'
};
