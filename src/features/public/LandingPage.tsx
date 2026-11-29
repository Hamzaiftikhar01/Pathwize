import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CalendarRange,
  ClipboardCheck,
  GitBranch,
  ShieldCheck,
} from 'lucide-react';
import {
  Button,
  Disclaimer,
  PathwiseLogo,
  RuleChip,
  StatusPill,
} from '../../components/ui/index.tsx';
import { api, extractApiError } from '../../lib/api.ts';
import { useAuth } from '../../lib/authContext.tsx';
import campusPanorama from '../../assets/images/islamabad_campus_panorama_1795911833193.jpg';
import campusCsBlock from '../../assets/images/islamabad_cs_block_1795911834298.jpg';
import campusLawns from '../../assets/images/islamabad_campus_lawns_1795911833625.jpg';

export function LandingPage() {
  const { me, refetchMe } = useAuth();
  const navigate = useNavigate();
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoErr, setDemoErr] = useState<string | null>(null);

  const handleDemoStudent = async () => {
    setDemoLoading(true);
    setDemoErr(null);
    try {
      await api.post('/auth/demo-student', { student: 'ayesha' });
      await refetchMe();
      navigate('/dashboard');
    } catch (err) {
      setDemoErr(extractApiError(err).message);
    } finally {
      setDemoLoading(false);
    }
  };

  const primaryCtaPath = me
    ? me.user.role === 'ADMIN'
      ? '/admin/schemes'
      : me.needsOnboarding
        ? '/onboarding'
        : '/dashboard'
    : '/register';

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#101828] flex flex-col">
      {/* Strict 3-zone top bar */}
      <header className="bg-white border-b border-[#E4E7EC]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          <Link to="/" className="whitespace-nowrap shrink-0">
            <PathwiseLogo />
          </Link>

          <nav
            className="hidden md:flex items-center gap-7 text-[14px] font-medium text-[#475467]"
            aria-label="Landing navigation"
          >
            <a href="#features" className="hover:text-[#101828] transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#campus" className="hover:text-[#101828] transition-colors whitespace-nowrap shrink-0">
              Campus
            </a>
            <a href="#programs" className="hover:text-[#101828] transition-colors whitespace-nowrap shrink-0">
              Programs
            </a>
            <a href="#principles" className="hover:text-[#101828] transition-colors whitespace-nowrap shrink-0">
              Deterministic rules
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {me ? (
              <Link to={primaryCtaPath}>
                <Button size="sm">Open Workspace</Button>
              </Link>
            ) : (
              <Link to="/login">
                <Button size="sm">Sign in</Button>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 sm:px-8 py-12 sm:py-16">
        {/* 2-Column Hero */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <div className="font-mono text-[12px] uppercase tracking-[0.12em] text-[#0F766E] font-semibold">
              Computer Science Degree Planning
            </div>
            <h1 className="text-[36px] sm:text-[46px] font-bold text-[#101828] tracking-tight leading-[1.12] mt-3 max-w-2xl [text-wrap:balance]">
              See what every course decision costs before you make it.
            </h1>
            <p className="text-[16px] text-[#475467] leading-relaxed mt-5 max-w-xl">
              Track your exact CGPA, audit every prerequisite and elective rule in your Scheme of
              Studies, plan each semester under credit limits, and simulate failing or dropping a
              course without touching your saved record.
            </p>

            <div className="flex flex-wrap items-center gap-3 mt-8">
              <Link to={primaryCtaPath}>
                <Button>
                  <span>{me ? 'Go to Dashboard' : 'Create Student Account'}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Button>
              </Link>
              {!me && (
                <Button variant="secondary" onClick={handleDemoStudent} disabled={demoLoading}>
                  {demoLoading ? 'Loading demo...' : 'Explore Demo Student (BSCS)'}
                </Button>
              )}
            </div>

            {demoErr && (
              <p className="text-[13px] text-[#B42318] mt-3">{demoErr}</p>
            )}

            <div className="mt-8 pt-6 border-t border-[#E4E7EC] flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-[#667085]">
              <span>100% deterministic engine</span>
              <span aria-hidden="true">·</span>
              <span>Every rule cites its clause</span>
              <span aria-hidden="true">·</span>
              <span>Zero AI guesswork</span>
            </div>
          </div>

          {/* Right Preview Card: Concrete Mechanism-to-Outcome Visual */}
          <div className="lg:col-span-5 flex flex-col justify-center">
            <div className="bg-white border border-[#E4E7EC] rounded-2xl shadow-[0_1px_2px_rgba(16,24,40,0.05)] p-6">
              <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#E4E7EC]">
                <div>
                  <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#667085]">
                    WHAT-IF SIMULATION PREVIEW
                  </div>
                  <div className="text-[15px] font-semibold text-[#101828] mt-0.5">
                    If you fail <span className="font-mono">CSC241</span> (OOP)
                  </div>
                </div>
                <StatusPill status="BLOCKED" />
              </div>

              <div className="grid grid-cols-2 gap-3 my-4">
                <div className="p-3.5 rounded-xl bg-[#FEF3F2] border border-[#FECDCA]">
                  <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#B42318]">
                    GRADUATION DELAY
                  </div>
                  <div className="text-[22px] font-bold text-[#B42318] tabular-nums mt-1">
                    +1 semester
                  </div>
                  <div className="text-[12px] text-[#B42318]/80 mt-0.5">
                    Spring 2028 → Fall 2028
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F9FAFB] border border-[#E4E7EC]">
                  <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#667085]">
                    BLAST RADIUS
                  </div>
                  <div className="text-[22px] font-bold text-[#101828] tabular-nums mt-1">
                    8 courses
                  </div>
                  <div className="text-[12px] text-[#667085] mt-0.5">
                    CSC303, CSC336, CSC498…
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E4E7EC] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono text-[13px] font-semibold text-[#101828]">
                      CSC499 · Senior Design Project II
                    </div>
                    <div className="text-[12px] text-[#475467] mt-0.5">
                      CSC499 waits for CSC498, which waits for CSC241
                    </div>
                  </div>
                  <span className="font-mono text-[12px] font-semibold text-[#B42318] shrink-0">
                    +1 term
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[#F9FAFB] border border-[#E4E7EC] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono text-[13px] font-semibold text-[#101828]">
                      CSC337 · Advanced Web Engineering
                    </div>
                    <div className="text-[12px] text-[#475467] mt-0.5">
                      CSC337 waits for CSC336, which waits for CSC241
                    </div>
                  </div>
                  <span className="font-mono text-[12px] font-semibold text-[#B42318] shrink-0">
                    +1 term
                  </span>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-[#E4E7EC] flex flex-wrap items-center justify-between gap-2">
                <RuleChip rule={{ doc: 'SoS FA24-BCS', verified: true }} />
                <span className="text-[12px] text-[#667085]">Saved record untouched</span>
              </div>
            </div>
          </div>
        </section>

        {/* 3 Feature Cards */}
        <section id="features" className="mt-16 grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white border border-[#E4E7EC] rounded-2xl p-6 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
            <ClipboardCheck className="w-5 h-5 text-[#0F766E] mb-4" aria-hidden="true" />
            <h2 className="text-[16px] font-semibold text-[#101828]">Degree Audit</h2>
            <p className="text-[14px] text-[#475467] mt-2 leading-relaxed">
              See every course grouped by category as Completed, In progress, Eligible, or Blocked.
              Click any blocked course to inspect missing prerequisites, dead-end elective risks,
              and which courses it unlocks.
            </p>
          </div>

          <div className="bg-white border border-[#E4E7EC] rounded-2xl p-6 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
            <CalendarRange className="w-5 h-5 text-[#0F766E] mb-4" aria-hidden="true" />
            <h2 className="text-[16px] font-semibold text-[#101828]">Semester Planner</h2>
            <p className="text-[14px] text-[#475467] mt-2 leading-relaxed">
              Generate deterministic Fastest (21 CH), Balanced (18 CH), or Lowest-Risk (15 CH)
              roadmaps to graduation, reorder courses between terms, and validate every move
              against prerequisites and seasonal offerings.
            </p>
          </div>

          <div className="bg-white border border-[#E4E7EC] rounded-2xl p-6 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
            <GitBranch className="w-5 h-5 text-[#0F766E] mb-4" aria-hidden="true" />
            <h2 className="text-[16px] font-semibold text-[#101828]">What-If Blast Radius</h2>
            <p className="text-[14px] text-[#475467] mt-2 leading-relaxed">
              Test failing, withdrawing, or postponing any course before registration closes. Compare
              baseline vs. scenario graduation terms, CGPA change, and exact dependency chains—then
              apply only if you confirm.
            </p>
          </div>
        </section>

        {/* COMSATS University Islamabad Campus Showcase */}
        <section id="campus" className="mt-14">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
            <div>
              <div className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#0F766E] font-semibold">
                COMSATS UNIVERSITY ISLAMABAD
              </div>
              <h2 className="text-[22px] sm:text-[24px] font-bold text-[#101828] tracking-tight mt-1">
                Park Road Campus, Islamabad
              </h2>
              <p className="text-[14px] text-[#475467] mt-1 max-w-2xl">
                Degree audits, prerequisite graphs, and semester roadmaps calibrated for Islamabad
                campus Computer Science cohorts.
              </p>
            </div>
            {!me && (
              <Button
                variant="secondary"
                size="sm"
                onClick={handleDemoStudent}
                disabled={demoLoading}
              >
                {demoLoading ? 'Loading demo...' : 'Try Islamabad Demo Student'}
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Primary wide panorama */}
            <figure className="lg:col-span-7 relative overflow-hidden rounded-2xl border border-[#E4E7EC] bg-[#101828] shadow-[0_1px_2px_rgba(16,24,40,0.05)] aspect-[16/10] lg:aspect-auto lg:min-h-[380px]">
              <img
                src={campusPanorama}
                alt="COMSATS University Islamabad Park Road campus red-brick academic blocks and central green lawns"
                className="w-full h-full object-cover"
              />
              <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#101828]/85 via-[#101828]/40 to-transparent p-5 pt-14">
                <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-white/80">
                  MAIN CAMPUS PANORAMA
                </div>
                <div className="text-[16px] font-semibold text-white mt-0.5">
                  Academic Blocks &amp; Central Lawns
                </div>
                <p className="text-[13px] text-white/80 mt-0.5">
                  Park Road, Chak Shahzad, Islamabad
                </p>
              </figcaption>
            </figure>

            {/* Secondary stacked pair */}
            <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
              <figure className="relative overflow-hidden rounded-2xl border border-[#E4E7EC] bg-[#101828] shadow-[0_1px_2px_rgba(16,24,40,0.05)] aspect-[16/10]">
                <img
                  src={campusCsBlock}
                  alt="Computer Science red-brick academic building exterior at COMSATS University Islamabad"
                  className="w-full h-full object-cover"
                />
                <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#101828]/85 via-[#101828]/35 to-transparent p-4 pt-12">
                  <div className="text-[14px] font-semibold text-white">
                    Computer Science Academic Block
                  </div>
                  <p className="text-[12px] text-white/80 mt-0.5">
                    BSCS, BSAI, BSSE &amp; BSDS degree tracks
                  </p>
                </figcaption>
              </figure>

              <figure className="relative overflow-hidden rounded-2xl border border-[#E4E7EC] bg-[#101828] shadow-[0_1px_2px_rgba(16,24,40,0.05)] aspect-[16/10]">
                <img
                  src={campusLawns}
                  alt="Terraced green campus lawns and walkways with Margalla Hills view at COMSATS University Islamabad"
                  className="w-full h-full object-cover"
                />
                <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#101828]/85 via-[#101828]/35 to-transparent p-4 pt-12">
                  <div className="text-[14px] font-semibold text-white">
                    Campus Lawns &amp; Walkways
                  </div>
                  <p className="text-[12px] text-white/80 mt-0.5">
                    Margalla Hills backdrop in Islamabad
                  </p>
                </figcaption>
              </figure>
            </div>
          </div>
        </section>

        {/* Supported CS Department Programs */}
        <section id="programs" className="mt-12 bg-white border border-[#E4E7EC] rounded-2xl p-6 shadow-[0_1px_2px_rgba(16,24,40,0.05)]">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
            <div>
              <div className="font-mono text-[11px] uppercase tracking-[0.1em] text-[#667085]">
                VERSIONED RULE PACKS
              </div>
              <h2 className="text-[18px] font-semibold text-[#101828] mt-1">
                Computer Science Department Programs
              </h2>
            </div>
            <span className="text-[13px] text-[#667085]">
              New intakes added via validated JSON imports
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { code: 'BSCS', name: 'BS Computer Science', scheme: 'FA24-BCS · Published' },
              { code: 'BSAI', name: 'BS Artificial Intelligence', scheme: 'FA26-BAI · Published' },
              { code: 'BSSE', name: 'BS Software Engineering', scheme: 'Ready for JSON import' },
              { code: 'BSDS', name: 'BS Data Science', scheme: 'Ready for JSON import' },
            ].map((prog) => (
              <div
                key={prog.code}
                className="p-4 rounded-xl bg-[#F9FAFB] border border-[#E4E7EC]"
              >
                <div className="font-mono text-[13px] font-bold text-[#0F766E]">{prog.code}</div>
                <div className="text-[14px] font-semibold text-[#101828] mt-1">{prog.name}</div>
                <div className="text-[12px] text-[#667085] mt-1">{prog.scheme}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Principles strip */}
        <section id="principles" className="mt-12 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white border border-[#E4E7EC] rounded-2xl p-6 flex items-start gap-4">
            <ShieldCheck className="w-5 h-5 text-[#0F766E] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h3 className="text-[15px] font-semibold text-[#101828]">Strict Student Privacy</h3>
              <p className="text-[13px] text-[#475467] mt-1 leading-relaxed">
                Every academic record, plan, and simulation is strictly scoped to your account on
                the server. Department administrators manage rule packs only and never see student
                grades or records.
              </p>
            </div>
          </div>
          <div className="bg-white border border-[#E4E7EC] rounded-2xl p-6 flex items-start gap-4">
            <ClipboardCheck className="w-5 h-5 text-[#0F766E] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h3 className="text-[15px] font-semibold text-[#101828]">Transparent Unverified Flags</h3>
              <p className="text-[13px] text-[#475467] mt-1 leading-relaxed">
                Where university regulations omit a clause—such as summer credit caps or repeat
                policies—Pathwise marks the derived calculation with an explicit yellow Unverified
                Rule citation.
              </p>
            </div>
          </div>
        </section>

        <Disclaimer />
      </main>
    </div>
  );
}
