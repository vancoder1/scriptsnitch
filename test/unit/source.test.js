import { test } from 'node:test';
import assert from 'node:assert/strict';
import { repoPathOf, verifyFile } from '../../src/analyze/source.js';
import { readSource, MAX_FILES } from '../../src/capture/source.js';
import { createGitHub } from '../../src/report/github.js';
import { sha256Hex } from '../../src/util/hash.js';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);

test('a URL path maps to the repository through its longest prefix', () => {
  const paths = { '/': '', '/static/': 'public/static/', '/static/build/': null };
  assert.equal(repoPathOf('/js/app.js', paths), 'js/app.js');
  assert.equal(repoPathOf('/static/app.js', paths), 'public/static/app.js');
  assert.equal(repoPathOf('/static/build/app-1.js', paths), undefined, 'a folder the deploy builds is not checked');
  assert.equal(repoPathOf('/js/app.js', { '/static/': '' }), undefined, 'outside every prefix');
  assert.equal(repoPathOf('/js/my%20app.js', paths), 'js/my app.js');
  for (const bad of ['/js/a%2F..%2F..%2Fsecret.js', '/js/%E0%A4%A.js', '/js/', '/js//app.js']) assert.equal(repoPathOf(bad, paths), null, bad);
});

test('a file outside the source, or on another origin, is not the source\'s to judge', () => {
  const source = { repo: 'o/r', branch: 'main', paths: { '/js/': 'js/' }, commit: A, onBranch: true, error: null, files: { '/js/a.js': 'f'.repeat(64) } };
  assert.equal(verifyFile(null, 'https://shop.example', 'https://shop.example/js/a.js', 'f'.repeat(64)), null);
  assert.equal(verifyFile(source, 'https://shop.example', 'https://shop.example/css/a.js', 'f'.repeat(64)), null);
  assert.equal(verifyFile(source, 'https://shop.example', 'https://cdn.example/js/a.js', 'f'.repeat(64)), null);
  assert.deepEqual(verifyFile(source, 'https://shop.example', 'https://shop.example/js/a.js?v=2', 'f'.repeat(64)), { ok: true, why: 'matches js/a.js in o/r at aaaaaaa' }, 'the query does not change the file');
});

// A GitHub API for one repository: the commits on main, and each file's text by commit.
function fakeApi({ onMain = [A], files = {}, branch = true, fail = () => null } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const u = new URL(url);
    calls.push({ path: `${u.pathname}${u.search}`, auth: init.headers.authorization ?? null, accept: init.headers.accept });
    const failed = fail(u.pathname);
    if (failed) return new Response('boom', { status: failed });
    let m;
    if ((m = /^\/api\/repos\/o\/r\/compare\/main\.\.\.([0-9a-f]+)$/.exec(u.pathname))) {
      if (onMain.includes(m[1])) return Response.json({ ahead_by: 0, behind_by: 3, status: 'behind', commits: [] });
      if (m[1] === B) return Response.json({ ahead_by: 1, behind_by: 2, status: 'diverged', commits: [] });
      return Response.json({ message: 'Not Found' }, { status: 404 });
    }
    if (u.pathname === '/api/repos/o/r/git/ref/heads/main') return branch ? Response.json({ object: { sha: A } }) : Response.json({ message: 'Not Found' }, { status: 404 });
    if ((m = /^\/api\/repos\/o\/r\/contents\/(.+)$/.exec(u.pathname))) {
      const text = files[u.searchParams.get('ref')]?.[decodeURIComponent(m[1])];
      return text === undefined ? Response.json({ message: 'Not Found' }, { status: 404 }) : new Response(text);
    }
    return new Response('unexpected', { status: 500 });
  };
  return { fetchImpl, calls };
}

const source = { repo: 'o/r', branch: 'main', paths: { '/js/': 'public/js/', '/js/built/': null }, token: 'SRC_TOKEN' };
const env = { SRC_TOKEN: 'ghp_readonly123', GITHUB_API_URL: 'http://api.test/api' };
const createClient = (o) => createGitHub({ ...o, backoff: () => 0 });
const read = (api, extra = {}) => readSource({ source, markerText: `${A}\n`, pathnames: ['/js/a.js'], env, fetchImpl: api.fetchImpl, createClient, ...extra });

test('the source is read at the commit the deploy marker names, with the token, from GITHUB_API_URL', async () => {
  const api = fakeApi({ files: { [A]: { 'public/js/a.js': '﻿window.a=1;', 'public/js/my b.js': 'b' } } });
  const out = await read(api, { pathnames: ['/js/a.js', '/js/a.js', '/js/gone.js', '/js/my%20b.js', '/js/built/x-1.js', '/css/c.js', '/js/a%2F..%2Fz.js'] });
  assert.deepEqual(out, {
    repo: 'o/r', branch: 'main', paths: source.paths, commit: A, onBranch: true, error: null,
    files: {
      // Hashed as Chrome hands it over: the byte-order mark dropped.
      '/js/a.js': sha256Hex(Buffer.from('window.a=1;', 'utf8')),
      '/js/gone.js': null,
      '/js/my%20b.js': sha256Hex(Buffer.from('b', 'utf8')),
      '/js/a%2F..%2Fz.js': null,
    },
  });
  assert.deepEqual(api.calls.map((c) => c.path), [`/api/repos/o/r/compare/main...${A}`, `/api/repos/o/r/contents/public/js/a.js?ref=${A}`, `/api/repos/o/r/contents/public/js/gone.js?ref=${A}`, `/api/repos/o/r/contents/public/js/my%20b.js?ref=${A}`]);
  assert.ok(api.calls.every((c) => c.auth === 'Bearer ghp_readonly123'));
  assert.deepEqual(api.calls.slice(1).map((c) => c.accept), Array(3).fill('application/vnd.github.raw'));
});

test('without a token the source is read unauthenticated, as a public repository can be', async () => {
  const api = fakeApi({ files: { [A]: { 'public/js/a.js': 'a' } } });
  const out = await read(api, { source: { ...source, token: undefined } });
  assert.equal(out.error, null);
  assert.ok(api.calls.every((c) => c.auth === null));
});

test('a commit off the branch, or not in the repository, is read as off the branch, and no file is fetched', async () => {
  for (const commit of [B, 'c'.repeat(40)]) {
    const api = fakeApi();
    const out = await read(api, { markerText: commit });
    assert.equal(out.onBranch, false, commit);
    assert.equal(out.error, null);
    assert.deepEqual(out.files, {});
    assert.ok(!api.calls.some((c) => c.path.includes('/contents/')));
  }
});

test('when the source cannot be read, the snapshot says why and claims nothing', async () => {
  const cases = [
    [{ markerText: null }, { commit: null, error: 'the deploy marker could not be read' }],
    [{ markerText: '<!doctype html>' }, { commit: null, error: 'the deploy marker does not hold a commit SHA' }],
    [{ env: { GITHUB_API_URL: env.GITHUB_API_URL } }, { commit: A, error: 'SRC_TOKEN is not set' }],
  ];
  for (const [extra, want] of cases) {
    const api = fakeApi();
    const out = await read(api, extra);
    assert.deepEqual({ commit: out.commit, onBranch: out.onBranch, error: out.error, files: out.files }, { ...want, onBranch: null, files: {} }, want.error);
    assert.deepEqual(api.calls, [], 'nothing asked of GitHub');
  }
  const noBranch = await read(fakeApi({ branch: false }), { markerText: 'c'.repeat(40) });
  assert.deepEqual([noBranch.onBranch, noBranch.error], [null, 'could not read main of o/r; check the repo, the branch and the token']);
  const down = await read(fakeApi({ fail: (p) => (p.includes('/compare/') ? 503 : null) }));
  assert.equal(down.onBranch, null);
  assert.match(down.error, /^could not compare aaaaaaa with main: HTTP 503/);
  const oneFile = await read(fakeApi({ files: { [A]: { 'public/js/a.js': 'a' } }, fail: (p) => (p.endsWith('/b.js') ? 502 : null) }), { pathnames: ['/js/a.js', '/js/b.js'] });
  assert.deepEqual(Object.keys(oneFile.files), ['/js/a.js'], 'the unread file is left out, not written as missing');
  assert.match(oneFile.error, /^1 of 2 files could not be read from o\/r: HTTP 502/);
});

test('a site that loads more own files than the cap has the first ones checked, and says so', async () => {
  const pathnames = Array.from({ length: MAX_FILES + 1 }, (_, i) => `/js/f${i}.js`);
  const out = await read(fakeApi(), { pathnames });
  assert.equal(Object.keys(out.files).length, MAX_FILES);
  assert.equal(out.error, `only the first ${MAX_FILES} of ${MAX_FILES + 1} files were checked`);
});
