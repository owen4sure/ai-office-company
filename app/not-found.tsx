export default function NotFound() {
  return (
    <div style={{ background: '#060a14', color: '#f0f4ff', fontFamily: 'system-ui, sans-serif', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', margin: 0 }}>
      <div style={{ textAlign: 'center', padding: '2rem' }}>
        <h2 style={{ fontSize: '3rem', fontWeight: 900, marginBottom: '0.5rem' }}>404</h2>
        <p style={{ color: '#94a3b8', marginBottom: '1.5rem' }}>找不到此頁面</p>
        <a href="/" style={{ background: '#6366f1', color: '#fff', padding: '0.75rem 1.5rem', borderRadius: '0.5rem', textDecoration: 'none' }}>
          返回首頁
        </a>
      </div>
    </div>
  )
}
