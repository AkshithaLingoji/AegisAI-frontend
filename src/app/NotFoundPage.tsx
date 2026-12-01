import { Link } from 'react-router-dom'
import { buttonClasses, StatePanel } from '@/components/ui'

export function NotFoundPage() {
  return (
    <>
    <h1 className="sr-only">Page not found</h1>
    <StatePanel
      variant="empty"
      title="This page doesn't exist"
      description="The address may be wrong, or the module hasn't been built yet."
      action={
        <Link to="/" className={buttonClasses('secondary')}>
          Back to start
        </Link>
      }
    />
    </>
  )
}
