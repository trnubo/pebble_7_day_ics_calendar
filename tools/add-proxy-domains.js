#!/usr/bin/env node
// Adds extra Internet permission domains to package.json before a build, so a
// custom proxy on another domain can be reached (manifestVersion 2 apps can
// only reach declared domains, and those are fixed at build time).
//
// Usage: PROXY_EXTRA_DOMAINS="proxy.example.net, other.example.org" node tools/add-proxy-domains.js [package.json]
// Intended for CI: it edits package.json in place; don't commit the result.
'use strict';
const fs = require('fs');

const file = process.argv[2] || 'package.json';
const raw = (process.env.PROXY_EXTRA_DOMAINS || '').trim();
if (!raw) {
  console.log('PROXY_EXTRA_DOMAINS is empty; no domains added.');
  process.exit(0);
}

const DOMAIN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;
const extra = raw.split(/[\s,]+/).filter(Boolean).map(d => d.toLowerCase());
const invalid = extra.filter(d => !DOMAIN.test(d));
if (invalid.length) {
  console.error('Invalid domain(s) in PROXY_EXTRA_DOMAINS: ' + invalid.join(', '));
  process.exit(1);
}

const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
const internet = (pkg.pebble.usesPermissions || []).find(p => p.name === 'Internet');
if (!internet) {
  console.error('No Internet permission in ' + file);
  process.exit(1);
}
if (!internet.parameters || !Array.isArray(internet.parameters.domains)) {
  // No domain list means Internet access isn't restricted to named domains.
  // Adding a list would narrow access, so leave the manifest alone.
  console.log('Internet permission has no domain list; no domains added.');
  process.exit(0);
}
const domains = internet.parameters.domains;
const added = extra.filter(d => domains.indexOf(d) < 0);
domains.push.apply(domains, added);
fs.writeFileSync(file, JSON.stringify(pkg, null, 2) + '\n');
console.log('Internet domains: ' + domains.join(', ') + (added.length ? ' (added ' + added.join(', ') + ')' : ''));
