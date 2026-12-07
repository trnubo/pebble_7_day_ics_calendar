// Run with: node tests/custom-clay.test.js
'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const config = require('../src/pkjs/config');

// Clay injects the function with toString(), so rebuild it the same way in an
// empty context: a stray require() or closure variable would fail here.
const injected = vm.runInNewContext('(' + require('../src/pkjs/custom-clay').toString() + ')');

const advanced = config.find(s => s.type === 'section' && s.items[0].defaultValue === 'Advanced');
assert(advanced.items.some(i => i.type === 'button' && i.id === 'advanced-toggle'));
assert(advanced.items.some(i => i.type === 'input' && i.messageKey === 'PROXY_URL'));

function page(proxyValue) {
  const handlers = {};
  function item(value) {
    return {value, hidden: false, listeners: {},
      get() { return this.value; }, set(v) { this.value = v; return this; },
      hide() { this.hidden = true; return this; }, show() { this.hidden = false; return this; },
      on(event, fn) { this.listeners[event] = fn; return this; }};
  }
  const toggle = item('Show advanced settings');
  const proxy = item(proxyValue);
  const clayConfig = {
    EVENTS: {AFTER_BUILD: 'AFTER_BUILD'},
    on(event, fn) { handlers[event] = fn; },
    getItemById: id => id === 'advanced-toggle' ? toggle : undefined,
    getItemByMessageKey: key => key === 'PROXY_URL' ? proxy : undefined
  };
  injected.call(clayConfig, {});
  assert.equal(proxy.hidden, false, 'nothing hidden before the page is built');
  handlers.AFTER_BUILD();
  return {toggle, proxy};
}

// Blank proxy: collapsed by default, button expands and collapses it.
{
  const {toggle, proxy} = page('');
  assert.equal(proxy.hidden, true);
  assert.equal(toggle.value, 'Show advanced settings');
  toggle.listeners.click();
  assert.equal(proxy.hidden, false);
  assert.equal(toggle.value, 'Hide advanced settings');
  toggle.listeners.click();
  assert.equal(proxy.hidden, true);
}

// A custom proxy in effect starts expanded so it isn't hidden from the user.
{
  const {toggle, proxy} = page('https://p.example/events');
  assert.equal(proxy.hidden, false);
  assert.equal(toggle.value, 'Hide advanced settings');
}

console.log('Advanced settings collapse tests passed');
