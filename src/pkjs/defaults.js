// Shared defaults for the phone-side code and the Clay settings page.
//
// DEFAULT_PROXY_URL is used when Settings > Advanced > Proxy URL is blank.
// It is the original upstream Google Apps Script proxy, so the app works out
// of the box like upstream; a custom proxy avoids sending ICS URLs to Google.
// package.json declares Internet without a domain list so any proxy can be
// chosen at runtime. If you add a "domains" list there, it must include this
// host (tests/proxy.test.js checks this).
module.exports = {
  DEFAULT_PROXY_URL: 'https://script.google.com/macros/s/AKfycbx1jdy_MFdaIuR6OwV9SvaXv7_EZWHBQboY8XjLEO2xFOkAEfefh87OWKBRIzXEeuM5tg/exec'
};
