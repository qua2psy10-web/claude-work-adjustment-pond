import '@testing-library/jest-dom'
import { beforeEach } from 'vitest'

// Node 25 以降は組み込みの localStorage が優先されるため、jsdom のものに差し替える
const dom = (globalThis as { jsdom?: { window: Window } }).jsdom
if (dom) Object.defineProperty(window, 'localStorage', { configurable: true, value: dom.window.localStorage })

// 自動保存した入力を次のテストに持ち越さない
beforeEach(() => dom?.window.localStorage.clear())
