import { Link } from 'react-router-dom'
import { Compass } from 'lucide-react'
import Button from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { useTitle } from '../../hooks/useTitle'

export default function NotFound() {
  useTitle('Page not found')
  return (
    <div style={{ minHeight: '60dvh', display: 'grid', placeItems: 'center' }}>
      <EmptyState icon={Compass} title="Page not found" action={<Link to="/"><Button>Go to my dashboard</Button></Link>}>
        The page you are looking for does not exist or you do not have access to it.
      </EmptyState>
    </div>
  )
}
