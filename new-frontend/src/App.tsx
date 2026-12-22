import { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import DashboardPage from './pages/DashboardPage.jsx';

const OfflineWorkspacePage = lazy(() => import('./offline/OfflineWorkspacePage.tsx'));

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
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
