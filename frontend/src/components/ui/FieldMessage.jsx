export default function FieldMessage({ error }) {
  if (!error) return null
  return <p className="text-red-700 text-xs mt-1">{error}</p>
}

export function fieldErrorCls(hasError, base = 'field-input') {
  return `${base} ${hasError ? 'border-red-500 focus:border-red-600 focus:ring-red-600' : ''}`
}
