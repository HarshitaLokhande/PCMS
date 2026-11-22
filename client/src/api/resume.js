import { api } from './client.js'
import { queryString } from './queryString.js'

const UPLOAD_TIMEOUT_MS = 30000

// RES-1 to RES-4 / D253 to D255. Never logs the file or resume text.

export async function uploadResume(file, options) {
  const form = new FormData()
  form.append('file', file)
  const { data } = await api.post('/resume', form, {
    ...options,
    timeoutMs: options?.timeoutMs ?? UPLOAD_TIMEOUT_MS,
  })
  return data
}

export async function getResume(options) {
  const { data } = await api.get('/resume', options)
  return data
}

export async function saveSkills(skills, options) {
  const { data } = await api.put('/resume/skills', { skills }, options)
  return data
}

export async function deleteResume(options) {
  const { data } = await api.delete('/resume', options)
  return data
}

export async function matchDrive(driveId, options) {
  const { data } = await api.get(`/resume/match${queryString({ driveId })}`, options)
  return data
}
