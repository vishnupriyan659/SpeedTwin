import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  AlertTriangle,
  MapPin,
  Route,
  Layers,
  Database,
  ShieldCheck,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { MOTION_EASE } from '../../motion/motionTokens.js';
import { useReducedMotionPref } from '../MotionPrimitives.jsx';

const PIPELINE_STEPS = [
  {
    step: '01',
    title: 'Road & Highway Selection',
    detail: 'Search or pick a National or State Highway alignment across Tamil Nadu.',
    status: 'Requires live road network catalog service',
    icon: Route,
  },
  {
    step: '02',
    title: 'Start & End Chainage Bounds',
    detail: 'Define exact start and destination coordinates along the corridor centerline.',
    status: 'Awaiting corridor submission service',
    icon: MapPin,
  },
  {
    step: '03',
    title: 'Geometry Extraction & Verification',
    detail: 'Retrieve road centerline alignment and verify horizontal curvature.',
    status: 'Service currently unavailable',
    icon: Layers,
  },
  {
    step: '04',
    title: 'Roadside Context & Infrastructure Extraction',
    detail: 'Extract schools, hospitals, rural junctions, village settlements, and posted limits.',
    status: 'Additional survey data required',
    icon: Database,
  },
  {
    step: '05',
    title: 'Automated Segmentation & Triage',
    detail: 'Generate 100 m assessment segments and run automated screening checks.',
    status: 'Service currently unavailable',
    icon: ShieldCheck,
  },
  {
    step: '06',
    title: 'Preliminary Assessment & Evidence Gaps',
    detail: 'Inspect preliminary risk flags alongside explicit missing signage and speed evidence.',
    status: 'Service currently unavailable',
    icon: AlertTriangle,
  },
  {
    step: '07',
    title: 'Authorised Review & Publication',
    detail: 'Require explicit engineering sign-off before publishing new assessed corridors.',
    status: 'Requires authorised reviewer access',
    icon: CheckCircle2,
  },
];

export default function ExploreOnboardingModal({ open, onClose }) {
  const reducedMotion = useReducedMotionPref();

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={reducedMotion ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#021218]/80 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            transition={
              reducedMotion
                ? { duration: 0 }
                : { duration: 0.26, ease: MOTION_EASE.out }
            }
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="New Corridor Onboarding Status"
            className="flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/16 bg-[#06222C]/98 text-[#F4F8FA] shadow-[0_24px_64px_rgba(2,10,16,0.75)]"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#FFB547]">
                  <Lock className="h-3.5 w-3.5" />
                  <span>Service Currently Unavailable</span>
                </div>
                <h2 className="mt-0.5 font-display text-lg font-bold text-white">
                  New Corridor Onboarding
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close onboarding modal"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/12 bg-[#031921] text-[#9BB3B9] hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto st-scroll p-5 space-y-4">
              <div className="rounded-xl border border-[#FFB547]/35 bg-[#1F170B]/85 p-3.5 text-sm leading-relaxed text-[#FFE0A8]">
                <strong className="font-semibold text-[#FFD085]">
                  Automated corridor onboarding is currently unavailable.
                </strong>{' '}
                Creating and storing new assessed corridors requires automated corridor processing,
                safety zone extraction, and engineering validation services. SpeedTwin does not
                fabricate unverified corridor assessments.
              </div>

              <div>
                <div className="mb-2 text-xs font-semibold text-[#DCE9ED]">
                  Guided 7-Step Onboarding Workflow
                </div>
                <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
                  {PIPELINE_STEPS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div key={item.step} className="flex items-start gap-3 py-2.5">
                        <span className="mt-0.5 font-mono text-xs font-bold text-[#5DF2BC] tabular-nums">
                          {item.step}
                        </span>
                        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#8FA8AE]" />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-[#F4F8FA]">{item.title}</div>
                          <div className="mt-0.5 text-xs text-[#9BB3B9]">{item.detail}</div>
                          <div className="mt-0.5 text-[11px] font-medium text-[#7B969D]">
                            {item.status}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between border-t border-white/10 bg-[#041B23]/95 px-5 py-3">
              <span className="text-xs text-[#8FA8AE]">
                Currently exploring corridors: NH-332 &amp; SH-58
              </span>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-[#0E3A47] px-4 py-1.5 text-xs font-semibold text-[#F4F8FA] hover:bg-[#144B5B] cursor-pointer"
              >
                Close
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
