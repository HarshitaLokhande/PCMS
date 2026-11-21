import { api } from './client.js'

// Returns { token, user } (D2).
export async function login(email, password) {
  const { data } = await api.post('/auth/login', { email, password }, { auth: false })
  return data
}

// Returns { token, user } (D2). Students only: the server ignores any role.
export async function register(name, email, password) {
  const { data } = await api.post('/auth/register', { name, email, password }, { auth: false })
  return data
}

// Returns { user }.
export async function me(options) {
  const { data } = await api.get('/auth/me', options)
  return data
}

// A 401 here may only mean a wrong current password (D32), so it does not log out (D47).
// The caller should call me() after a 401 to tell the two cases apart.
export async function changePassword(currentPassword, newPassword) {
  const { data } = await api.post(
    '/auth/change-password',
    { currentPassword, newPassword },
    { handleUnauthorized: false }
  )
  return data
}

// Returns { message }. Same answer whether the email exists (D32, D40).
export async function forgotPassword(email) {
  const { data } = await api.post('/auth/forgot-password', { email }, { auth: false })
  return data
}

// Returns { message }. Body is only { token, password } (D237, D247).
export async function resetPassword({ token, password }) {
  const { data } = await api.post('/auth/reset-password', { token, password }, { auth: false })
  return data
}
