interface Tab {
  id: number
  label: string
  isValid: boolean | null  // null = 未入力
}

interface TabBarProps {
  tabs: Tab[]
  activeTab: number
  onSelect: (id: number) => void
}

export function TabBar({ tabs, activeTab, onSelect }: TabBarProps) {
  return (
    <nav className="flex border-b border-gray-200 bg-white rounded-t-lg max-sm:rounded-none sticky top-0 z-10">
      {tabs.map((tab) => {
        const badge =
          tab.isValid === null ? null
          : tab.isValid
          ? <span className="ml-1 text-green-600 text-xs max-sm:absolute max-sm:top-1.5 max-sm:right-2">✓</span>
          : <span className="ml-1 text-red-500 text-xs max-sm:absolute max-sm:top-1.5 max-sm:right-2">✗</span>

        return (
          <button
            key={tab.id}
            onClick={() => onSelect(tab.id)}
            className={`relative max-sm:flex-1 max-sm:px-0 sm:px-4 py-2 pointer-coarse:min-h-11 text-xs sm:text-sm font-medium border-b-2 transition-colors ${
              activeTab === tab.id
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {/* 狭い画面では番号と名前を2行に分ける */}
            <span className="max-sm:block max-sm:w-[4em] max-sm:mx-auto max-sm:break-keep">{tab.label}</span>
            {badge}
          </button>
        )
      })}
    </nav>
  )
}
