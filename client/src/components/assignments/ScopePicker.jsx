import { Checkbox, Select } from '../ui'

const ANY = ''

function programmeMatches(programme, departmentId, categoryId) {
  if (departmentId && String(programme.departmentId) !== String(departmentId)) return false
  if (categoryId && String(programme.categoryId) !== String(categoryId)) return false
  return true
}

// D207: admin picks department, category and programmes; PO sees fixed department/category and programmes of that department.
export default function ScopePicker({
  role,
  user,
  departmentId,
  categoryId,
  programmeIds,
  onChange,
  departments = [],
  categories = [],
  programmes = [],
  disabled = false,
}) {
  if (role === 'coordinator') return null

  const departmentOptions = [
    { value: ANY, label: 'Any' },
    ...departments.map((row) => ({ value: String(row._id), label: row.name })),
  ]
  const categoryOptions = [
    { value: ANY, label: 'Any' },
    ...categories.map((row) => ({ value: String(row._id), label: row.name })),
  ]

  const selectedDepartmentId = role === 'po' ? user?.departmentId || ANY : departmentId || ANY
  const selectedCategoryId =
    role === 'po' ? (user?.categoryId ? String(user.categoryId) : ANY) : categoryId || ANY

  const visibleProgrammes = programmes.filter((programme) =>
    programmeMatches(
      programme,
      selectedDepartmentId || null,
      role === 'po' ? user?.categoryId || null : selectedCategoryId || null
    )
  )

  const departmentName =
    departments.find((row) => String(row._id) === String(user?.departmentId))?.name || 'Your department'
  const categoryName = user?.categoryId
    ? categories.find((row) => String(row._id) === String(user.categoryId))?.name || 'Your category'
    : 'Any'

  function toggleProgramme(id, checked) {
    const key = String(id)
    const next = checked
      ? [...new Set([...programmeIds.map(String), key])]
      : programmeIds.map(String).filter((value) => value !== key)
    onChange({ programmeIds: next })
  }

  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="text-sm font-medium text-gray-800">Scope</legend>

      {role === 'admin' && (
        <div className="grid grid-cols-1 gap-3">
          <Select
            label="Department"
            options={departmentOptions}
            value={departmentId || ANY}
            onChange={(event) =>
              onChange({ departmentId: event.target.value || ANY, programmeIds: [] })
            }
            disabled={disabled}
          />
          <Select
            label="Category"
            options={categoryOptions}
            value={categoryId || ANY}
            onChange={(event) =>
              onChange({ categoryId: event.target.value || ANY, programmeIds: [] })
            }
            disabled={disabled}
          />
        </div>
      )}

      {role === 'po' && (
        <dl className="grid grid-cols-1 gap-3">
          <div>
            <dt className="text-sm text-gray-600">Department</dt>
            <dd className="mt-0.5 text-base text-gray-900">{departmentName}</dd>
          </div>
          <div>
            <dt className="text-sm text-gray-600">Category</dt>
            <dd className="mt-0.5 text-base text-gray-900">{categoryName}</dd>
          </div>
        </dl>
      )}

      <div className="space-y-2">
        <p className="text-sm font-medium text-gray-800">Programmes</p>
        {visibleProgrammes.length === 0 ? (
          <p className="text-sm text-gray-600">Nothing here yet</p>
        ) : (
          visibleProgrammes.map((programme) => {
            const id = String(programme._id)
            return (
              <Checkbox
                key={id}
                label={programme.name}
                checked={programmeIds.map(String).includes(id)}
                onChange={(checked) => toggleProgramme(id, checked)}
                disabled={disabled}
              />
            )
          })
        )}
      </div>
    </fieldset>
  )
}
