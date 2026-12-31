import { useCallback, useEffect, useState } from 'react'

/**
 * Minimal data-fetching hook.
 *  - `deps` are the inputs of the request; changing them refetches.
 *  - Previous data stays on screen while a new request is in flight (`loading` = true).
 */
export function useQuery(fetcher, deps = []) {
  const [state, setState] = useState({ key: null, data: undefined, error: null })
  const [tick, setTick] = useState(0)
  const key = `${tick}|${JSON.stringify(deps)}`

  useEffect(() => {
    let alive = true
    fetcher()
      .then((data) => alive && setState({ key, data, error: null }))
      .catch((error) => alive && setState((s) => ({ key, data: s.data, error })))
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const refetch = useCallback(() => setTick((t) => t + 1), [])
  const loading = state.key !== key
  return { data: state.data, error: loading ? null : state.error, loading, refetch }
}
