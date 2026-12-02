// False alarm: a real deploy. The marker names the next commit on main and the file is that commit's.
import * as base from './source-base.js';

export const respond = (ctx) => base.respond(ctx, { commit: base.COMMIT_2 });
