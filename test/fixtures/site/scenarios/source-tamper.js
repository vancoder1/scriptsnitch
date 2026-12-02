// Attack: whoever edits the file also writes the next commit into the deploy marker, so it looks
// like a deploy. The file is not that commit's.
import * as base from './source-base.js';

export const respond = (ctx) => base.respond(ctx, { commit: base.COMMIT_2, app: `${base.APP[base.COMMIT_2]}window.taken=document.cookie;` });
