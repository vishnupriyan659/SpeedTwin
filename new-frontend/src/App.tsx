import { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import DashboardPage from './pages/DashboardPage.jsx';

const OfflineWorkspacePage = lazy(() => import('./offline/OfflineWorkspacePage.tsx'));
const FieldValidationWorkspacePage = lazy(() => import('./field-validation/FieldValidationWorkspacePage.tsx'));
const InterventionLearningWorkspacePage = lazy(
  () => import('./intervention-learning/InterventionLearningWorkspacePage.tsx')
);

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route
          path="/offline"
          element={
            <Suspense
              fallback={
                <div className="flex h-screen items-center justify-center bg-[#031B23] text-sm text-[#5DF2BC]">
                  Loading SpeedTwin Offline Workspace...
                </div>
              }
            >
              <OfflineWorkspacePage />
            </Suspense>
          }
        />
        <Route
          path="/field-validation"
          element={
            <Suspense
              fallback={
                <div className="flex h-screen items-center justify-center bg-[#031B23] text-sm text-[#5DF2BC]">
                  Loading SpeedTwin Field Validation Workspace...
                </div>
              }
            >
              <FieldValidationWorkspacePage />
            </Suspense>
          }
        />
        <Route
          path="/intervention-learning"
          element={
            <Suspense
              fallback={
                <div className="flex h-screen items-center justify-center bg-[#031B23] text-sm text-[#5DF2BC]">
                  Loading SpeedTwin Phase 6 Self-Learning Digital Twin Workspace...
                </div>
              }
            >
              <InterventionLearningWorkspacePage />
            </Suspense>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
