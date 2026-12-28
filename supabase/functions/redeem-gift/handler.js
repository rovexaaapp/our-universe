const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const maximumBytes = 128;

async function readToken(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;

  const buffer = new Uint8Array(maximumBytes);
  let length = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      if (length + value.length > maximumBytes) {
        await reader.cancel();
        return null;
      }
      buffer.set(value, length);
      length += value.length;
    }
    const {token} = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(buffer.subarray(0, length))) ?? {};
    return typeof token === 'string' && tokenPattern.test(token) ? token : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

async function tokenDigest(token) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function giftRedemptionHandler({origin, corsHeaders, findViewer, issueSession}) {
  return async request => {
    const headers = new Headers({'Cache-Control': 'no-store', 'Vary': 'Origin'});
    if (request.headers.get('origin') !== origin) {
      return Response.json({error: 'Invitation unavailable.'}, {status: 403, headers});
    }

    headers.set('Access-Control-Allow-Origin', origin);
    headers.set('Access-Control-Allow-Headers', corsHeaders['Access-Control-Allow-Headers']);
    headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
    const unavailable = status => Response.json({error: 'Invitation unavailable.'}, {status, headers});
    if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers});
    if (request.method !== 'POST') return unavailable(405);

    const token = await readToken(request);
    if (!token) return unavailable(400);

    try {
      const digest = await tokenDigest(token);
      const viewer = await findViewer(digest);
      if (!viewer) return unavailable(401);

      const session = await issueSession(viewer);
      if (!session || session.user.id !== viewer || await findViewer(digest) !== viewer) return unavailable(401);
      return Response.json({access_token: session.access_token, refresh_token: session.refresh_token}, {headers});
    } catch {
      // Send a generic result and never log invitation values or Auth credentials.
      return unavailable(503);
    }
  };
}
