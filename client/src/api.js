const GENERIC_ERROR = 'Something went wrong. Please try again.';

/**
 * Calls the backend (same-origin /api) and returns the parsed JSON body.
 * Always throws an Error whose message is safe to show to the user.
 */
export async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(path, {
      ...options,
      credentials: 'include',
      headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
    });
  } catch {
    throw new Error('Cannot reach the server. Check your internet connection and try again.');
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (data?.message) throw new Error(data.message);
    // The body was not our JSON error format (e.g. a platform error page).
    if (response.status >= 500) throw new Error('The service is temporarily unavailable. Please try again in a moment.');
    throw new Error(GENERIC_ERROR);
  }
  return data ?? {};
}
