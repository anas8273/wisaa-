// Private adapter entry, deliberately separate from the public build.
// The adapter validates the native review identity before dispatch.
import app from '../cloudflare/published81/review-entry.js';
import {privateReviewFetch} from '../cloudflare/published81/private-review-adapter.js';

export default {
  fetch(request, env, ctx) {
    return privateReviewFetch(request, env, ctx, app);
  },
};
