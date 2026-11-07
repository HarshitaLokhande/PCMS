import { API_URL } from './config.js'
import { clearToken, getToken } from '../utils/tokenStorage.js'

export const NETWORK_ERROR_MESSAGE = 'Cannot reach the server. Check your connection and try again.'
const GENERIC_ERROR_MESSAGE = 'Something went wrong. Please try again.'

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

let unauthorizedHandler = null

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = typeof fn === 'function' ? fn : null
}

const networkError = () => new ApiError(0, 'NETWORK_ERROR', NETWORK_ERROR_MESSAGE)

// Returns null for an empty body and undefined when the body is not JSON.
async function readJson(response) {
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

// handleUnauthorized: false leaves a 401 to the caller (no token clearing, no logout), see D47.
export async function request(
  path,
  { method = 'GET', body, auth = true, signal, handleUnauthorized = true } = {}
) {
  const headers = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const token = auth ? getToken() : null
  if (token) headers.Authorization = `Bearer ${token}`

  let response
  let payload
  try {
    response = await fetch(`${API_URL}/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    })
    payload = await readJson(response)
  } catch (error) {
    // Callers cancel on unmount; that is not a network failure.
    if (error?.name === 'AbortError') throw error
    throw networkError()
  }

  if (payload === undefined) throw networkError()

  if (response.ok) {
    return { data: payload?.data ?? null, meta: payload?.meta }
  }

  if (!payload || typeof payload !== 'object') throw networkError()

  const error = new ApiError(
    response.status,
    payload.code || 'UNKNOWN_ERROR',
    payload.message || GENERIC_ERROR_MESSAGE,
    payload.details
  )

  if (response.status === 401 && auth && token && handleUnauthorized) {
    clearToken()
    unauthorizedHandler?.(error)
  }

  throw error
}

export const api = {
  get: (path, options) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
  delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
}

// Turns [{ path: 'body.email', message }] into { email: message }, keeping the first message per field.
export function fieldErrors(error) {
  const result = {}
  if (!(error instanceof ApiError) || !Array.isArray(error.details)) return result
  for (const item of error.details) {
    if (!item || typeof item.path !== 'string' || !item.message) continue
    const field = item.path.split('.').pop()
    if (field && !(field in result)) result[field] = item.message
  }
  return result
}

export function errorMessage(error) {
  return error instanceof ApiError ? error.message : GENERIC_ERROR_MESSAGE
}
