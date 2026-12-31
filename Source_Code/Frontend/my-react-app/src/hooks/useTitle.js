import { useEffect } from 'react'

export function useTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · Sahayak AI` : 'Sahayak AI – Grievance Redressal'
  }, [title])
}
