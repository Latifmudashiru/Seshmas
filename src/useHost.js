import { useSyncExternalStore } from 'react'
import {
  HOST_CODE,
  HOST_CODE_IS_DEMO_DEFAULT,
  enterHostMode,
  exitHostMode,
  getIsHost,
  subscribeHost,
} from './hostMode.js'

// Host mode flag for the current device. `enter(code)` returns true when the code was right.
export function useHost() {
  const isHost = useSyncExternalStore(subscribeHost, getIsHost, () => false)
  return {
    isHost,
    configured: !!HOST_CODE,
    demoCode: HOST_CODE_IS_DEMO_DEFAULT ? HOST_CODE : null,
    enter: (code) => enterHostMode(code),
    exit: exitHostMode,
  }
}
