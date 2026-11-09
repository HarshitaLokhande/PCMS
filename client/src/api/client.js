import { API_URL } from './config.js'
import { clearToken, getToken } from '../utils/tokenStorage.js'

export const NETWORK_ERROR_MESSAGE = 'Cannot reach the server. Check your connection and try again.'
export const TIMEOUT_MESSAGE = 'The server took too long to answer. Please try again.'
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
const timeoutError = () => new ApiError(0, 'TIMEOUT', TIMEOUT_MESSAGE)

// One signal that aborts when the caller aborts or when timeoutMs passes. cleanup() must always run.
function withTimeout(callerSignal, timeoutMs) {
  if (!timeoutMs) return { signal: callerSignal, timedOut: () => false, cleanup: () => {} }

  const controller = new AbortController()
  let didTimeOut = false
  const abortFromCaller = () => controller.abort(callerSignal.reason)
  if (callerSignal?.aborted) controller.abort(callerSignal.reason)
  else callerSignal?.addEventListener('abort', abortFromCaller, { once: true })

  const timer = setTimeout(() => {
    didTimeOut = true
    controller.abort()
  }, timeoutMs)

  return {
    signal: controller.signal,
    timedOut: () => didTimeOut,
    cleanup: () => {
      clearTimeout(timer)
      callerSignal?.removeEventListener('abort', abortFromCaller)
    },
  }
}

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
// FormData is sent untouched without a Content-Type, so the browser adds the multipart boundary (D65).
export async function request(
  path,
  { method = 'GET', body, auth = true, signal, timeoutMs, handleUnauthorized = true } = {}
) {
  const isFormData = body instanceof FormData
  const headers = { Accept: 'application/json' }
  if (body !== undefined && !isFormData) headers['Content-Type'] = 'application/json'
  const token = auth ? getToken() : null
  if (token) headers.Authorization = `Bearer ${token}`

  let requestBody
  if (isFormData) requestBody = body
  else if (body !== undefined) requestBody = JSON.stringify(body)

  const abort = withTimeout(signal, timeoutMs)
  let response
  let payload
  try {
    response = await fetch(`${API_URL}/api${path}`, {
      method,
      headers,
      body: requestBody,
      signal: abort.signal,
    })
    payload = await readJson(response)
  } catch (error) {
    if (abort.timedOut()) throw timeoutError()
    // Callers cancel on unmount; that is not a network failure.
    if (error?.name === 'AbortError') throw error
    throw networkError()
  } finally {
    abort.cleanup()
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
