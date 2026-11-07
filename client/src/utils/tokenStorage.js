const TOKEN_KEY = 'pcms_token'

// Used when localStorage is blocked (private mode, storage disabled), so the session still works until reload.
let memoryToken = null
let storageBlocked = false

export function getToken() {
  try {
    return storageBlocked ? memoryToken : window.localStorage.getItem(TOKEN_KEY)
  } catch {
    storageBlocked = true
    return memoryToken
  }
}

export function setToken(token) {
  memoryToken = token
  try {
    if (!storageBlocked) window.localStorage.setItem(TOKEN_KEY, token)
  } catch {
    storageBlocked = true
  }
}

export function clearToken() {
  memoryToken = null
  try {
    window.localStorage.removeItem(TOKEN_KEY)
  } catch {
    storageBlocked = true
  }
}
