import { Nav } from './components/Nav'
import { Hero } from './components/Hero'
import { RiskSection } from './components/RiskSection'
import { TransformSection } from './components/TransformSection'
import { ArchitectureSection } from './components/ArchitectureSection'
import { DecisionsSection } from './components/DecisionsSection'
import { WorkflowsSection } from './components/WorkflowsSection'
import { EvidenceSection } from './components/EvidenceSection'
import { InstallBrowserSection } from './components/InstallBrowserSection'
import { InstallAgentSection } from './components/InstallAgentSection'
import { LimitationsSection } from './components/LimitationsSection'
import { SignatureFooter } from './components/SignatureFooter'
import { VeilStage } from './components/VeilStage'
import { useReveals } from './hooks/useReveals'

export default function App() {
  useReveals()

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <VeilStage />
      <div className="veil-scrim" aria-hidden="true" />
      <div className="grain" aria-hidden="true" />

      <Nav />

      <main id="main">
        <Hero />
        <RiskSection />
        <TransformSection />
        <ArchitectureSection />
        <DecisionsSection />
        <WorkflowsSection />
        <EvidenceSection />
        <InstallBrowserSection />
        <InstallAgentSection />
        <LimitationsSection />
      </main>

      <SignatureFooter />
    </>
  )
}
