import { useState, type ComponentProps } from 'react'

interface Props extends Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type'> {
  value: number
  onChange: (n: number) => void
}

// 入力中の文字列をそのまま保持する数値入力欄。
// 数値だけを保持すると「0.05」の入力途中（0 → 0.0）で欄が消え、「5」になってしまう
export function NumberInput({ value, onChange, ...rest }: Props) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      type="number"
      inputMode="decimal"
      min={0}
      {...rest}
      value={draft ?? (value || '')}
      onChange={(e) => {
        setDraft(e.target.value)
        onChange(Math.max(0, parseFloat(e.target.value) || 0))
      }}
      onBlur={() => setDraft(null)}
    />
  )
}
