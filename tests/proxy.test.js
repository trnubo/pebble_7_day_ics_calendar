// Run with: node tests/proxy.test.js
// Loads the whole of src/pkjs/index.js with stubbed Pebble, Clay and XHR.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('src/pkjs/index.js', 'utf8');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const DEFAULT_PROXY_URL = require('../src/pkjs/defaults').DEFAULT_PROXY_URL;
const messageKeys = {};
pkg.pebble.messageKeys.forEach((name, i) => { messageKeys[name] = 10000 + i; });

function load(options) {
  options = options || {};
  const store = Object.assign({}, options.store);
  const env = {store, requests: [], messages: [], listeners: {}, logs: [], claySettings: null};
  function Request() { this.readyState = 0; this.status = 0; this.responseText = ''; }
  Request.prototype.open = function(method, url) { this.url = url; };
  Request.prototype.send = function() {
    env.requests.push(this.url);
    if (options.respond) return options.respond(this);
    this.readyState = 4;
    this.status = 200;
    this.responseText = JSON.stringify([{timestampMs: Date.now() + 60000, title: 'Event'}]);
    this.onreadystatechange();
  };
  function Clay() {}
  Clay.prototype.getSettings = response => JSON.parse(response);
  Clay.prototype.setSettings = settings => { env.claySettings = settings; };
  Clay.prototype.generateUrl = () => 'data:clay';
  const modules = {
    'pebble-clay': Clay,
    './config': [],
    './defaults': {DEFAULT_PROXY_URL},
    'message_keys': messageKeys,
    './theme-weather': {create: () => ({setAuto() {}})}
  };
  const context = {
    require: name => {
      if (!(name in modules)) throw new Error('unexpected require ' + name);
      return modules[name];
    },
    localStorage: {
      getItem: k => Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null,
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: k => { delete store[k]; }
    },
    XMLHttpRequest: Request,
    Pebble: {
      addEventListener: (name, fn) => { env.listeners[name] = fn; },
      sendAppMessage: (payload, ok) => { env.messages.push(payload); if (ok) ok(); },
      getActiveWatchInfo: () => ({platform: 'basalt'}),
      openURL: () => {}
    },
    console: {log: line => env.logs.push(String(line))},
    setTimeout, clearTimeout, Date, JSON, Math, Number, String, Array, Object,
    ArrayBuffer, DataView, Uint8Array, Error, isFinite, parseInt, encodeURIComponent
  };
  if (options.permissions) context.Pebble.permissions = options.permissions;
  vm.createContext(context);
  vm.runInContext(source, context);
  env.context = context;
  env.statuses = () => env.messages.filter(m => 'SYNC_STATUS' in m).map(m => m.SYNC_STATUS);
  env.save = settings => {
    const dict = {};
    Object.keys(settings).forEach(k => { dict[messageKeys[k]] = settings[k]; });
    env.listeners.webviewclosed({response: JSON.stringify(dict)});
  };
  return env;
}

const ics = 'https://cal.example.org/a b/feed.ics?x=1&y=2#frag';

// 1. buildProxyRequestUrl
{
  const {context} = load();
  const encoded = encodeURIComponent(ics);
  for (const ch of [':', '/', '?', '&', '#', ' ']) assert(!encoded.includes(ch), ch);
  assert.equal(context.buildProxyRequestUrl('https://p.example/events', ics),
    'https://p.example/events?url=' + encoded);
  assert.equal(context.buildProxyRequestUrl('https://p.example/events?token=x', ics),
    'https://p.example/events?token=x&url=' + encoded);
  assert.equal(context.buildProxyRequestUrl('https://p.example/events?', ics),
    'https://p.example/events?url=' + encoded);
  assert.equal(context.buildProxyRequestUrl('https://p.example/events?token=x&', ics),
    'https://p.example/events?token=x&url=' + encoded);
}

// 2. getProxyUrl, proxyHost and validation
{
  const env = load();
  const {context, store} = env;
  assert.equal(context.getProxyUrl(), DEFAULT_PROXY_URL, 'missing');
  for (const bad of ['', '   ', 'http://p.example/events', 'https://', 'https:///path',
    'ftp://p.example', 'p.example/events', 'https://p.example/a b', 'https://p.example/#x',
    'https://user@/x', 'https://bad_host!/x', 'javascript:alert(1)']) {
    store.user_proxy_url = bad;
    assert.equal(context.getProxyUrl(), DEFAULT_PROXY_URL, JSON.stringify(bad));
  }
  store.user_proxy_url = '  https://p.example/events?token=abc  ';
  assert.equal(context.getProxyUrl(), 'https://p.example/events?token=abc');
  assert.equal(context.proxyHost('https://user:secret@P.Example:8443/x?token=1'), 'p.example');
  assert.equal(context.proxyHost('https://192.168.1.10/events'), '192.168.1.10');
  assert.equal(context.proxyHost('https://[fd00::1]:8443/events'), '[fd00::1]');
  assert.equal(context.proxyHost(DEFAULT_PROXY_URL) !== '', true, 'default must be valid');
}

// Internet is declared. If it is restricted to a domain list, the default
// proxy's host must be in it; without a list, any host may be requested.
{
  const {context} = load();
  const host = context.proxyHost(DEFAULT_PROXY_URL);
  const internet = pkg.pebble.usesPermissions.find(p => p.name === 'Internet');
  assert(internet, 'Internet permission declared');
  const domains = internet.parameters && internet.parameters.domains;
  if (domains) {
    assert(domains.some(d => host === d || host.endsWith('.' + d)),
      'default proxy host ' + host + ' is not in Internet domains ' + domains);
    assert(!domains.some(d => /google/i.test(d)), 'no Google domains');
  }
  assert(!/script\.google/.test(source), 'no Apps Script URL in index.js');
}

// 3. Saving settings
{
  const future = Date.now() + 3600000;
  const cached = JSON.stringify({'https://a.example/a.ics': [{timestampMs: future, title: 'Old'}]});
  const env = load({store: {user_ical_url_1: 'https://a.example/a.ics'}});
  const {store} = env;

  // Changing the proxy clears the feed cache and last_fetch_time.
  store.calendar_feed_cache = cached;
  store.last_fetch_time = '123';
  // Make the sync fail without writing a new cache, so the effect of saving is visible.
  env.context.XMLHttpRequest.prototype.send = function() { env.requests.push(this.url); this.ontimeout(); };
  env.save({PROXY_URL: ' https://p.example/events?token=s3cret '});
  assert.equal(store.user_proxy_url, 'https://p.example/events?token=s3cret');
  assert.equal(store.last_fetch_time, undefined);
  assert.equal(env.requests.at(-1),
    'https://p.example/events?token=s3cret&url=' + encodeURIComponent('https://a.example/a.ics'));
  assert.deepEqual(JSON.parse(store.calendar_feed_cache), {'https://a.example/a.ics': []},
    'old proxy events were dropped, not reused as stale data');
  assert(env.logs.includes('JS: Using proxy host p.example (custom)'));
  assert(!env.logs.some(l => l.includes('s3cret') || l.includes('a.example')), 'no URLs or tokens logged');
  assert(!env.messages.some(m => JSON.stringify(m).includes('p.example')), 'proxy URL never sent to watch');

  // Saving the same value keeps the cache.
  store.calendar_feed_cache = cached;
  env.context.XMLHttpRequest.prototype.send = function() { env.requests.push(this.url); this.ontimeout(); };
  env.save({PROXY_URL: 'https://p.example/events?token=s3cret'});
  assert.deepEqual(JSON.parse(store.calendar_feed_cache)['https://a.example/a.ics'].map(e => e.title),
    ['Old'], 'same proxy: cached events kept as fallback');
  store.calendar_feed_cache = cached;
  assert.equal(env.context.saveProxySetting('https://p.example/events?token=s3cret'), 'unchanged');
  assert.equal(store.calendar_feed_cache, cached);

  // An invalid value is rejected, the previous one kept, and the watch told.
  const before = env.messages.length;
  env.save({PROXY_URL: 'http://insecure.example/events'});
  assert.equal(store.user_proxy_url, 'https://p.example/events?token=s3cret');
  assert(env.logs.includes('JS: Ignoring invalid proxy URL'));
  assert(env.messages.slice(before).some(m => m.SYNC_STATUS === 'Bad proxy URL'));

  // Blank means "use the default" and clears the stored value and cache.
  store.calendar_feed_cache = cached;
  assert.equal(env.context.saveProxySetting('   '), 'changed');
  assert.equal(store.user_proxy_url, undefined);
  assert.equal(store.calendar_feed_cache, undefined);
  assert.equal(env.context.getProxyUrl(), DEFAULT_PROXY_URL);

  // Settings page is pre-filled with the effective (stored) value.
  store.user_proxy_url = 'https://p.example/x';
  env.listeners.showConfiguration();
  assert.equal(env.claySettings.PROXY_URL, 'https://p.example/x');
}

// Default proxy is used when Advanced is blank, one request per calendar.
{
  const env = load({store: {user_ical_url_1: 'https://a.example/1.ics', user_ical_url_2: 'https://a.example/2.ics'}});
  env.context.fetchIcal();
  assert.deepEqual(env.requests, [
    DEFAULT_PROXY_URL + '?url=' + encodeURIComponent('https://a.example/1.ics'),
    DEFAULT_PROXY_URL + '?url=' + encodeURIComponent('https://a.example/2.ics')
  ]);
  assert(env.logs.includes('JS: Using proxy host ' + env.context.proxyHost(DEFAULT_PROXY_URL) + ' (default)'));
}

(async () => {
  const calendars = {user_ical_url_1: 'https://a.example/1.ics', user_proxy_url: 'https://p.example/events'};

  // 5. Denied permission (plain value): no XHR, watch told why.
  {
    const queried = [];
    const env = load({store: calendars, permissions: {query: p => { queried.push(p); return 'denied'; }}});
    env.context.fetchIcal();
    assert.deepEqual(queried, ['Internet/p.example']);
    assert.equal(env.requests.length, 0, 'no XHR when denied');
    assert.deepEqual(env.statuses(), ['Proxy not permitted']);
    assert(env.logs.includes('JS: Proxy host p.example not permitted'));
    assert.equal(env.context.syncBusy, false);
  }

  // Denied permission (promise).
  {
    const env = load({store: calendars, permissions: {query: () => Promise.resolve('denied')}});
    env.context.fetchIcal();
    await new Promise(r => setImmediate(r));
    assert.equal(env.requests.length, 0);
    assert.deepEqual(env.statuses(), ['Proxy not permitted']);
  }

  // Granted / prompt / rejected / throwing / missing API: the request is attempted.
  for (const query of [() => 'granted', () => Promise.resolve('prompt'),
    () => Promise.reject(new Error('x')), () => { throw new Error('x'); }, () => undefined]) {
    const env = load({store: calendars, permissions: {query}});
    env.context.fetchIcal();
    await new Promise(r => setImmediate(r));
    assert.equal(env.requests.length, 1, String(query));
    assert.deepEqual(env.statuses(), []);
  }

  // Status 0 from a custom proxy maps to 'Proxy not permitted'...
  const status0 = req => { req.readyState = 4; req.status = 0; req.onreadystatechange(); };
  {
    const env = load({store: calendars, respond: status0});
    env.context.fetchIcal();
    assert.deepEqual(env.statuses(), ['Proxy not permitted']);
  }
  // ...as does NotAllowedError thrown by send()...
  {
    const env = load({store: calendars, respond: () => {
      const e = new Error('blocked'); e.name = 'NotAllowedError'; throw e;
    }});
    env.context.fetchIcal();
    assert.deepEqual(env.statuses(), ['Proxy not permitted']);
  }
  // ...but status 0 from the default proxy stays a generic error.
  {
    const env = load({store: {user_ical_url_1: 'https://a.example/1.ics'}, respond: status0});
    env.context.fetchIcal();
    assert.deepEqual(env.statuses(), ['error']);
  }

  console.log('Proxy URL, settings, permission and logging tests passed');
})().catch(e => { console.error(e); process.exit(1); });
