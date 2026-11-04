'use client'

import Navigation from './Navigation'
import Hero from './Hero'
import Team from './Team'
import Workflow from './Workflow'
import Highlights from './Highlights'
import Footer from './Footer'

interface LandingPageProps {
  onGetStarted?: () => void
}

export default function LandingPage({ onGetStarted }: LandingPageProps) {
  return (
    <div className="overflow-x-hidden" style={{ background: 'var(--bg-base)', color: 'var(--text-primary)' }}>
      <Navigation />
      <Hero onCta={onGetStarted} />
      <Team />
      <Workflow />
      <Highlights />
      <Footer />
    </div>
  )
}
