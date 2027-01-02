// api.js: requests to the server, and safe access to this browser's storage.
export const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch {} },
  keys() { try { return Object.keys(localStorage); } catch { return []; } },
  json(k, fallback) { try { return JSON.parse(localStorage.getItem(k)) || fallback; } catch { return fallback; } },
};

// Throws an Error with .status (0 when there is no connection).
export async function api(path, body, headers) {
  let r;
  try {
    r = await fetch('/api' + path, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json', ...headers } : headers,
      body: body && JSON.stringify(body), signal: AbortSignal.timeout(10000),
    });
  } catch { throw Object.assign(new Error('No connection. Try again.'), { status: 0 }); }
  let data = null;
  try { data = await r.json(); } catch {}
  if (!r.ok || !data) throw Object.assign(new Error((data && data.error) || 'Something went wrong. Try again.'), { status: r.ok ? 500 : r.status, banned: data && data.banned });
  return data;
}
