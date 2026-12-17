import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import LiveDrivePage from './pages/LiveDrivePage.jsx';
import DynamicExplorerPage from './pages/DynamicExplorerPage.jsx';
import ChennaiCityPage from './pages/ChennaiCityPage.jsx';
import VerificationPage from './pages/VerificationPage.jsx';
import ScenariosBudgetPage from './pages/ScenariosBudgetPage.jsx';
import DatasetsPage from './pages/DatasetsPage.jsx';
import ValidationPage from './pages/ValidationPage.jsx';
import ReportsAuditPage from './pages/ReportsAuditPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import { useAppStore } from './store/useAppStore.js';

export default function App() {
  const fetchCorridors = useAppStore((s) => s.fetchCorridors);

  useEffect(() => {
    fetchCorridors();
  }, [fetchCorridors]);

  return (
    <BrowserRouter>
      <Layout>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/drive" element={<LiveDrivePage />} />
          <Route path="/chennai" element={<ChennaiCityPage />} />
          <Route path="/explorer" element={<DynamicExplorerPage />} />
          <Route path="/verification" element={<VerificationPage />} />
          <Route path="/scenarios" element={<ScenariosBudgetPage />} />
          <Route path="/datasets" element={<DatasetsPage />} />
          <Route path="/validation" element={<ValidationPage />} />
          <Route path="/reports" element={<ReportsAuditPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  );
}
