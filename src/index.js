// SPDX-License-Identifier: GPL-3.0-or-later OR Apache-2.0
// Copyright (c) 2026 kadohack12

import { onRequestGet as searchHandler } from '../functions/api/search.js';

const API_PATH = '/api/search';

function methodNotAllowed() {
  return new Response(JSON.stringify({ success: false, error: 'Méthode non autorisée.' }), {
    status: 405,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      Allow: 'GET',
      'Cache-Control': 'no-store',
    },
  });
}

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);

    if (pathname.replace(/\/+$/, '') === API_PATH) {
      if (request.method !== 'GET') return methodNotAllowed();

      return searchHandler({ request, env, waitUntil: ctx.waitUntil.bind(ctx) });
    }

    return env.ASSETS.fetch(request);
  },
};
