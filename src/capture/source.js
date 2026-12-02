// What a site's source repository holds, read by the collect job (design §8, "Source"): the commit
// the deploy marker names, whether it is on the branch, and, at that commit, the content hash of each
// own file the pages loaded under the source paths. It records and never judges.
import { createGitHub, HttpError } from '../report/github.js';
import { COMMIT, repoPathOf } from '../analyze/source.js';
import { asChromeSees } from './crosscheck.js';
import { sha256Hex } from '../util/hash.js';

// One API call per file: a site whose pages load more own files than this has the first ones checked.
export const MAX_FILES = 200;

export async function readSource({ source, markerText, pathnames, env, fetchImpl = fetch, createClient = createGitHub }) {
  const out = { repo: source.repo, branch: source.branch, paths: source.paths, commit: null, onBranch: null, error: null, files: {} };
  if (markerText === null) return { ...out, error: 'the deploy marker could not be read' };
  const commit = markerText.trim().toLowerCase();
  if (!COMMIT.test(commit)) return { ...out, error: 'the deploy marker does not hold a commit SHA' };
  out.commit = commit;
  const token = source.token ? env[source.token] : undefined;
  if (source.token && !token) return { ...out, error: `${source.token} is not set` };
  const gh = createClient({ token, repo: source.repo, apiUrl: env.GITHUB_API_URL || undefined, fetchImpl, timeoutMs: 30000 });

  try {
    out.onBranch = (await gh.compare(source.branch, commit)).aheadBy === 0;
  } catch (err) {
    if (!(err instanceof HttpError && err.status === 404)) return { ...out, error: `could not compare ${commit.slice(0, 7)} with ${source.branch}: ${err.message}` };
    // GitHub answers 404 both for a commit it does not have and for a repository the token cannot
    // read: only a readable branch makes it the commit.
    const branch = await gh.getRef(`heads/${source.branch}`).catch(() => null);
    if (!branch) return { ...out, error: `could not read ${source.branch} of ${source.repo}; check the repo, the branch and the token` };
    out.onBranch = false;
  }
  if (!out.onBranch) return out;

  const wanted = [...new Set(pathnames)].flatMap((p) => {
    const repoPath = repoPathOf(p, source.paths);
    return repoPath === undefined ? [] : [[p, repoPath]];
  });
  const checked = wanted.slice(0, MAX_FILES);
  const failures = [];
  for (const [pathname, repoPath] of checked) {
    if (repoPath === null) { out.files[pathname] = null; continue; }
    try {
      const bytes = await gh.getRaw(repoPath, commit);
      // Hashed as Chrome hands a script over (decoded as UTF-8, the byte-order mark dropped).
      out.files[pathname] = bytes ? sha256Hex(asChromeSees(bytes, '')) : null;
    } catch (err) {
      failures.push(err.message);
    }
  }
  if (failures.length) out.error = `${failures.length} of ${checked.length} files could not be read from ${source.repo}: ${failures[0]}`;
  else if (wanted.length > checked.length) out.error = `only the first ${MAX_FILES} of ${wanted.length} files were checked`;
  return out;
}
