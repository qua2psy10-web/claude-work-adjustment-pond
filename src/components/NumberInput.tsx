import { useState, type ComponentProps } from 'react'

interface Props extends Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type'> {
  value: number
  onChange: (n: number) => void
  signed?: boolean      // 負の値も受け付ける
}

// 入力中の文字列をそのまま保持する数値入力欄。
// 数値だけを保持すると「0.05」の入力途中（0 → 0.0）で欄が消え、「5」になってしまう
export function NumberInput({ value, onChange, signed, ...rest }: Props) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <input
      type="number"
      inputMode={signed ? 'text' : 'decimal'}      // iPhone の小数用キーボードにはマイナスがない
      min={signed ? undefined : 0}
      {...rest}
      value={draft ?? (value || '')}
      onChange={(e) => {
        setDraft(e.target.value)
        const n = parseFloat(e.target.value) || 0
        onChange(signed ? n : Math.max(0, n))
      }}
      onBlur={() => setDraft(null)}
    />
  )
}
