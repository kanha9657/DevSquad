import { BrowserRouter } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { Toaster } from 'react-hot-toast'
import AuthProvider from './context/AuthProvider'
import AppRoutes from './routes/AppRoutes'

export default function App() {
  return (
    <BrowserRouter>
      <MotionConfig reducedMotion="user">
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 3800,
            style: { borderRadius: 12, border: '1px solid #e2e8f0', boxShadow: '0 12px 32px rgba(20,43,74,.14)', fontFamily: 'var(--font)', fontSize: 14, color: '#1e293b' },
            success: { iconTheme: { primary: '#14b8a6', secondary: '#fff' } },
          }}
        />
      </MotionConfig>
    </BrowserRouter>
  )
}
