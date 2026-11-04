import type { Metadata, Viewport } from 'next'
import './globals.css'
import { Geist_Mono, Noto_Sans_TC } from 'next/font/google'
import { cn } from '@/lib/utils'

const notoSansTc = Noto_Sans_TC({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-noto-tc',
  display: 'swap',
})

const geistMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'AI Office — 老闆室',
  description: '多 Agent 協作的虛擬 AI 辦公室',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="zh-TW" className={cn('font-sans', notoSansTc.variable, geistMono.variable)}>
      <body className="bg-gray-950 text-white antialiased" suppressHydrationWarning>{children}</body>
    </html>
  )
}
