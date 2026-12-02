// A site's source repository (design §8, "Source"): with one set up, an own file under its paths
// must have the bytes the repository holds at the commit the deploy marker names, a commit on the
// branch. A deploy alone accepts none of these files.

export const COMMIT = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;

// The repository path that serves a URL path: the longest prefix in paths decides. undefined when
// no prefix covers it or the longest one maps to null (a folder the deploy builds, not the
// repository); null when it is covered but cannot be a file in the repository.
export function repoPathOf(pathname, paths) {
  const prefix = Object.keys(paths).filter((p) => pathname.startsWith(p)).sort((a, b) => b.length - a.length)[0];
  if (prefix === undefined || paths[prefix] === null) return undefined;
  let rest;
  try { rest = decodeURIComponent(pathname.slice(prefix.length)); } catch { return null; }
  const path = `${paths[prefix]}${rest}`;
  return path.split('/').every((s) => s && s !== '.' && s !== '..') ? path : null;
}

const SHORT = 7;

// What the repository says of one file, or null when the file is not under the site's source.
// { ok } for a match; otherwise why not, and whether the check could not run at all.
export function verifyFile(source, site, url, hash) {
  if (!source) return null;
  let u;
  try { u = new URL(url); } catch { return null; }
  const repoPath = u.origin === site ? repoPathOf(u.pathname, source.paths) : undefined;
  if (repoPath === undefined) return null;
  const unavailable = (why) => ({ ok: false, unavailable: true, why: `your own file is new or changed, and could not be checked against ${source.repo}: ${why}` });
  if (!source.commit) return unavailable(source.error ?? 'the deploy marker names no commit');
  const at = `${source.repo} at ${source.commit.slice(0, SHORT)}`;
  if (source.onBranch === null) return unavailable(source.error ?? `could not tell whether ${source.commit.slice(0, SHORT)} is on ${source.branch}`);
  if (!source.onBranch) return { ok: false, why: `the deploy marker names ${source.commit.slice(0, SHORT)}, which is not on ${source.branch} of ${source.repo}` };
  if (!Object.hasOwn(source.files, u.pathname)) return unavailable(source.error ?? 'the file was not read');
  const want = source.files[u.pathname];
  if (want === null) return { ok: false, why: `your own file is not in ${at}` };
  if (want !== hash) return { ok: false, why: `your own file differs from ${repoPath} in ${at}` };
  return { ok: true, why: `matches ${repoPath} in ${at}` };
}
