// The demo shop deployed from a repository (design §8, "Source"): the sign-in page loads an own file
// the repository holds, /deploy-version.txt names the deployed commit, and github.test answers as
// GitHub's API would for the repository demo/shop, whose main has two commits.
import * as baseline from './baseline.js';

export const COMMIT_1 = '1'.repeat(40);
export const COMMIT_2 = '2'.repeat(40);
export const APP = { [COMMIT_1]: 'window.app={version:1};', [COMMIT_2]: 'window.app={version:2};' };

function github(ctx) {
  const json = (status, body) => ({ status, type: 'application/json', body: JSON.stringify(body) });
  const compare = /^\/api\/repos\/demo\/shop\/compare\/main\.\.\.([0-9a-f]+)$/.exec(ctx.path);
  if (compare) return APP[compare[1]] ? json(200, { status: 'behind', ahead_by: 0, behind_by: 1, commits: [] }) : json(404, { message: 'Not Found' });
  if (ctx.path === '/api/repos/demo/shop/contents/public/js/app.js' && APP[ctx.query.get('ref')]) return { type: 'application/vnd.github.raw', body: APP[ctx.query.get('ref')] };
  return json(404, { message: 'Not Found' });
}

export function respond(ctx, { commit = COMMIT_1, app = APP[commit] } = {}) {
  if (ctx.host === 'github.test') return github(ctx);
  if (ctx.host === 'shop.test' && ctx.path === '/login') {
    return { headers: baseline.headers, body: baseline.pages['/login'](ctx).replace('</head>', '<script src="/js/app.js"></script></head>') };
  }
  if (ctx.host === 'shop.test' && ctx.path === '/js/app.js') return { body: app };
  if (ctx.host === 'shop.test' && ctx.path === '/deploy-version.txt') return { type: 'text/plain', body: `${commit}\n` };
  return baseline.respond(ctx);
}
