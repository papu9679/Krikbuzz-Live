export const base = import.meta.env.VITE_API_URL || ''
export const path = '/matches/demo'
export function cached(key, fallback = null) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback
  } catch {
    return fallback
  }
}
export function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* Storage can be disabled. */
  }
}
export async function api(endpoint, body) {
  const token = cached('kb-session')?.token
  const response = await fetch(base + '/api' + endpoint, {
    method: body ? 'POST' : 'GET',
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) {
    if (response.status === 401 && token) window.dispatchEvent(new Event('kb-expired'))
    throw new Error(result.error || 'Request failed. Try again.')
  }
  return result
}
