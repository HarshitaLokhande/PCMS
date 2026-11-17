const ANY = ''

export function emptyScopeForm() {
  return { departmentId: ANY, categoryId: ANY, programmeIds: [] }
}

export function scopeFormFromAssignment(scope) {
  return {
    departmentId: scope?.departmentId ? String(scope.departmentId) : ANY,
    categoryId: scope?.categoryId ? String(scope.categoryId) : ANY,
    programmeIds: Array.isArray(scope?.programmeIds) ? scope.programmeIds.map(String) : [],
  }
}

export function scopePayloadFromForm(form, role) {
  if (role === 'coordinator') return undefined

  if (role === 'po') {
    if (!form.programmeIds || form.programmeIds.length === 0) return undefined
    return { programmeIds: form.programmeIds.map(String) }
  }

  const scope = {}
  if (form.departmentId) scope.departmentId = form.departmentId
  if (form.categoryId) scope.categoryId = form.categoryId
  if (form.programmeIds?.length) scope.programmeIds = form.programmeIds.map(String)
  if (!scope.departmentId && !scope.categoryId && !scope.programmeIds) return undefined
  return scope
}

export function scopeFormsEqual(leftForm, rightForm) {
  if (leftForm.departmentId !== rightForm.departmentId) return false
  if (leftForm.categoryId !== rightForm.categoryId) return false
  const leftIds = [...leftForm.programmeIds].map(String).sort()
  const rightIds = [...rightForm.programmeIds].map(String).sort()
  return leftIds.length === rightIds.length && leftIds.every((value, index) => value === rightIds[index])
}

export function isUsableScopeForm(form) {
  return Boolean(form?.departmentId || form?.categoryId || (form?.programmeIds || []).length > 0)
}
