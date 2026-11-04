'use client'

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html lang="zh-TW">
      <body style={{ background: '#060a14', color: '#f0f4ff', fontFamily: 'system-ui, sans-serif', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', margin: 0 }}>
        <div style={{ textAlign: 'center', padding: '2rem' }}>
          <h2 style={{ fontSize: '1.5rem', marginBottom: '1rem' }}>發生錯誤</h2>
          <p style={{ color: '#94a3b8', marginBottom: '1.5rem' }}>{error.message || '請稍後再試'}</p>
          <button
            onClick={reset}
            style={{ background: '#6366f1', color: '#fff', border: 'none', padding: '0.75rem 1.5rem', borderRadius: '0.5rem', cursor: 'pointer' }}
          >
            重試
          </button>
        </div>
      </body>
    </html>
  )
}
