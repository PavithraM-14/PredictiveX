import { useCallback, useEffect, useRef, useState } from 'react'

/** Fetch helper: { data, error, loading, reload }. Re-runs when `deps` change; ignores stale responses. */
export function useApi(fetcher, deps = [], { interval } = {}) {
  const [state, setState] = useState({ data: null, error: null, loading: true })
  const seq = useRef(0)
  const fn = useRef(fetcher)
  fn.current = fetcher

  const load = useCallback(async (silent = false) => {
    const id = ++seq.current
    if (!silent) setState((s) => ({ ...s, loading: true }))
    try {
      const data = await fn.current()
      if (id === seq.current) setState({ data, error: null, loading: false })
    } catch (e) {
      if (id === seq.current) setState((s) => ({ data: silent ? s.data : null, error: e, loading: false }))
    }
  }, [])

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load() }, deps)
  useEffect(() => {
    if (!interval) return undefined
    const t = setInterval(() => load(true), interval)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interval, ...deps])

  return { ...state, reload: () => load(true), setData: (d) => setState((s) => ({ ...s, data: d })) }
}
