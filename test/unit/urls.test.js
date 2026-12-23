import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isBuildToken, classifyUrl, slotOf, findVolatileParams, maskParams, tokenMentions } from '../../src/analyze/urls.js';

const buildNames = readFileSync(new URL('../fixtures/build-names.txt', import.meta.url), 'utf8')
  .split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));

test('recognises build tokens in file names from real bundlers', () => {
  assert.ok(buildNames.length >= 40);
  for (const url of buildNames) assert.equal(classifyUrl(url, { own: true }).kind, 'hashed', url);
});

test('ordinary file names are not hashed', () => {
  for (const url of [
    'https://shop.test/js/jquery.min.js', 'https://shop.test/js/analytics.js', 'https://shop.test/main.js',
    'https://shop.test/js/bundle-legacy.js', 'https://shop.test/js/promo2024banner.js', 'https://shop.test/js/checkoutvalidation.js',
    'https://shop.test/wp-includes/js/jquery/jquery-migrate.min.js', 'https://js.stripe.com/v3/',
  ]) assert.notEqual(classifyUrl(url, { own: true }).kind, 'hashed', url);
});

test('isBuildToken wants something that looks random', () => {
  assert.equal(isBuildToken('3f2a1c9b'), true);
  assert.equal(isBuildToken('CLlpVvjr'), true);
  assert.equal(isBuildToken('deadbeef'), false); // hex without a digit reads as a word
  assert.equal(isBuildToken('analytics2024'), false);
  assert.equal(isBuildToken('abc123'), false); // too short
});

test('lowercase words joined by a dash or underscore are names, not build tokens', () => {
  assert.equal(isBuildToken('lib-react'), false);
  assert.equal(isBuildToken('jstz_min'), false);
  assert.equal(isBuildToken('lib-router'), false);
  assert.equal(isBuildToken('B_x-9aQz'), true);
  assert.equal(classifyUrl('https://shop.example/js/jstz_min.js', { own: true }).kind, 'floating');
});

test('the build token is the last token-like part of a file name', () => {
  for (const [url, slot] of [
    ['https://shop.example/static/js/lib-react.eac87ac700.js', 'https://shop.example/static/js/lib-react.{token}.js'],
    ['https://shop.example/static/js/async/LoginForm.3f2a1c9b.js', 'https://shop.example/static/js/async/LoginForm.{token}.js'],
    ['https://shop.example/static/js/main.3f2a1c9b.chunk.js', 'https://shop.example/static/js/main.{token}.chunk.js'],
    ['https://shop.example/assets/index-B_x-9aQz.js', 'https://shop.example/assets/index-{token}.js'],
  ]) assert.equal(slotOf(url, classifyUrl(url, { own: true })), slot, url);
});

test('own path versions are versioned, third-party query versions float', () => {
  const own = classifyUrl('https://shop.example/js/modernizr-2.6.2.min.js', { own: true });
  assert.equal(own.kind, 'versioned');
  assert.equal(own.version, '2.6.2');
  assert.equal(classifyUrl('https://cdn.example/npm/jquery@3.7.1/dist/jquery.min.js', { own: false }).version, '3.7.1');
  assert.equal(classifyUrl('https://cdn.example/libs/lib/1.2.3/lib.js', { own: false }).kind, 'versioned');
  assert.equal(classifyUrl('https://connect.facebook.net/signals/config/1?v=2.9.1', { own: false }).kind, 'floating');
  const wp = classifyUrl('https://shop.example/wp-content/plugins/x/x.js?ver=6.4.2', { own: true });
  assert.equal(wp.kind, 'floating');
  assert.equal(wp.queryVersion, '6.4.2');
});

test('major-only versions count as floating', () => {
  assert.equal(classifyUrl('https://cdn.example/npm/jquery@3/dist/jquery.min.js', { own: false }).kind, 'floating');
  assert.equal(classifyUrl('https://js.stripe.com/v3/', { own: false }).kind, 'floating');
});

test('blob, data and wasm scripts are code without a URL', () => {
  assert.equal(classifyUrl('blob:https://shop.example/550e8400-e29b-41d4-a716-446655440000', { own: true }).kind, 'code');
  assert.equal(classifyUrl('data:text/javascript,alert(1)', { own: false }).kind, 'code');
  assert.equal(classifyUrl('wasm://wasm/0012abcd', { own: false }).kind, 'code');
});

test('slots replace build tokens and versions with placeholders', () => {
  const a = 'https://shop.example/assets/main.3f2a1c9b.js';
  const b = 'https://shop.example/assets/main.9e8d7c6b.js';
  assert.equal(slotOf(a, classifyUrl(a, { own: true })), 'https://shop.example/assets/main.{token}.js');
  assert.equal(slotOf(a, classifyUrl(a, { own: true })), slotOf(b, classifyUrl(b, { own: true })));
  const j = 'https://cdn.example/npm/jquery@3.7.1/dist/jquery.min.js';
  assert.equal(slotOf(j, classifyUrl(j, { own: false })), 'https://cdn.example/npm/jquery@{version}/dist/jquery.min.js');
  const v = 'https://cdn.example/npm/jquery@3.8.0/dist/jquery.min.js';
  assert.equal(slotOf(j, classifyUrl(j, { own: false })), slotOf(v, classifyUrl(v, { own: false })));
  const wp = 'https://shop.example/x.js?ver=6.4.2&a=1';
  assert.equal(slotOf(wp, classifyUrl(wp, { own: true })), 'https://shop.example/x.js?a=1&ver={version}');
});

test('finds per-visit query parameters by comparing two visits', () => {
  const vol = findVolatileParams(['https://tags.example/x.js?cb=1&id=GTM-1', 'https://a.example/y.js?t=5'], ['https://tags.example/x.js?cb=2&id=GTM-1', 'https://a.example/y.js?t=5']);
  assert.deepEqual([...vol].sort(), ['https://tags.example/x.js#cb']);
});

test('maskParams removes the per-visit parameters of that path only', () => {
  const vol = new Set(['https://tags.example/x.js#cb']);
  assert.equal(maskParams('https://tags.example/x.js?cb=7&id=GTM-1', vol), 'https://tags.example/x.js?id=GTM-1');
  assert.equal(maskParams('https://other.example/x.js?cb=7', vol), 'https://other.example/x.js?cb=7');
});

test('two scripts on one path are not volatility, and account keys are never masked', () => {
  const gtm = (id) => `https://www.googletagmanager.com/gtm.js?id=${id}`;
  assert.deepEqual([...findVolatileParams([gtm('GTM-A1'), gtm('GTM-B2')], [gtm('GTM-A1'), gtm('GTM-B2')])], []);
  assert.deepEqual([...findVolatileParams([gtm('GTM-A1')], [gtm('GTM-B2')])], [], 'a container that differs between visits is a different script, never a token');
  const w = (cb) => `https://cdn.example/widget.js?cb=${cb}`;
  assert.deepEqual([...findVolatileParams([w('1'), w('2')], [w('3'), w('4')])], ['https://cdn.example/widget.js#cb']);
});

test('isBuildToken takes 8 to 40 characters and runs of up to five lowercase letters', () => {
  const forty = 'Ab1'.repeat(13) + 'Z';
  assert.equal(forty.length, 40);
  assert.equal(isBuildToken(forty), true);
  assert.equal(isBuildToken(`${forty}9`), false);
  assert.equal(isBuildToken('Abcdef12'), true);
  assert.equal(isBuildToken('Abcdefg1'), false);
});

test('a URL that does not parse is classified, never thrown on', () => {
  for (const url of ['x', 'webpack://shop/src/x.js', '']) {
    assert.equal(classifyUrl(url).kind, 'floating', url);
    assert.equal(typeof slotOf(url), 'string', url);
  }
});

test('build ids in directories: Next.js and Magento', () => {
  const buildId = 'aB3dE5fG7hJ9kL1mN3pQ5';
  const next = `https://shop.example/_next/static/${buildId}/_buildManifest.js`;
  assert.deepEqual(classifyUrl(next), { kind: 'hashed', token: buildId });
  assert.equal(slotOf(next), 'https://shop.example/_next/static/{token}/_buildManifest.js');
  assert.equal(classifyUrl('https://shop.example/_next/static/chunks/main.js').kind, 'floating', 'chunks is a folder, not a build id');
  const magento = 'https://shop.example/static/version1700000000/frontend/Magento/luma/en_US/requirejs/require.js';
  assert.deepEqual(classifyUrl(magento), { kind: 'versioned', version: '1700000000' });
  assert.equal(slotOf(magento), 'https://shop.example/static/version{version}/frontend/Magento/luma/en_US/requirejs/require.js');
});

test('an all-digit name stays floating, with its slot whole; only its mention in a chunk map can be looked for', () => {
  const url = 'https://shop.example/static/js/async/39371.7082718093.js';
  assert.equal(classifyUrl(url).kind, 'floating');
  assert.equal(slotOf(url), url);
  const [quoted] = tokenMentions(url);
  assert.ok('{39371:"7082718093",39395:"a9d3"}'.includes(quoted));
  assert.ok(!'x=7082718093;y="17082718093"'.includes(quoted), 'a number names no file');
  assert.deepEqual(tokenMentions('https://shop.example/js/main.3f2a1c9b.js'), ['3f2a1c9b']);
  assert.deepEqual(tokenMentions('https://shop.example/12345678.js'), [], 'a whole name of digits');
  assert.deepEqual(tokenMentions('https://shop.example/js/app.js'), []);
});

test('percent-escapes do not hide a build token or a version; a floating name keeps its slot', () => {
  const at = (path) => { const url = `https://shop.example${path}`; const c = classifyUrl(url); return [c.kind, slotOf(url)]; };
  assert.deepEqual(at('/js/evil.%33f2a1c9b.js'), ['hashed', 'https://shop.example/js/evil.{token}.js']);
  assert.deepEqual(at('/js/lib-1%2E2.3.js'), ['versioned', 'https://shop.example/js/lib-{version}.js']);
  assert.deepEqual(at('/%7Euser/main.3f2a1c9b.js'), ['hashed', 'https://shop.example/%7Euser/main.{token}.js']);
  assert.deepEqual(at('/%7Euser/app.js'), ['floating', 'https://shop.example/%7Euser/app.js']);
});
