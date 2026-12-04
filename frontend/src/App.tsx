import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AppLayout } from './components/layout/AppLayout';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { LoginPage } from './pages/LoginPage';
// Pages load on demand so the 3D studio and PDF code do not weigh down the login screen.
const page = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })));
const DashboardPage = page(() => import('./pages/DashboardPage'), 'DashboardPage');
const LeadsPage = page(() => import('./pages/LeadsPage'), 'LeadsPage');
const ProjectsPage = page(() => import('./pages/ProjectsPage'), 'ProjectsPage');
const CreateProjectWizard = page(() => import('./pages/CreateProjectWizard'), 'CreateProjectWizard');
const DesignStudioPage = page(() => import('./pages/DesignStudioPage'), 'DesignStudioPage');
const CustomizeItemPage = page(() => import('./pages/CustomizeItemPage'), 'CustomizeItemPage');
const PricingPage = page(() => import('./pages/PricingPage'), 'PricingPage');
const QuotationPreviewPage = page(() => import('./pages/QuotationPreviewPage'), 'QuotationPreviewPage');
const OrdersPage = page(() => import('./pages/OrdersPage'), 'OrdersPage');
const InventoryPage = page(() => import('./pages/InventoryPage'), 'InventoryPage');
const ReportsPage = page(() => import('./pages/ReportsPage'), 'ReportsPage');
const ClientsPage = page(() => import('./pages/ClientsPage'), 'ClientsPage');
const EvaluationPage = page(() => import('./pages/EvaluationPage'), 'EvaluationPage');
const MobileDesignPage = page(() => import('./pages/MobileDesignPage'), 'MobileDesignPage');
import { useAuthStore } from './stores/useAuthStore';

const LoginGate: React.FC = () => {
  const { isAuthenticated } = useAuthStore();
  if (isAuthenticated) return <Navigate to="/dashboard" replace />;
  return <LoginPage />;
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Toaster 
        position="top-right" 
        toastOptions={{
          duration: 3000,
          style: {
            background: '#0F1629',
            color: '#fff',
            fontSize: '13px',
            borderRadius: '10px',
          }
        }}
      />
      <Suspense fallback={<div className="p-8 text-sm text-slate-500">Loading…</div>}>
      <Routes>
        <Route path="/login" element={<LoginGate />} />

        {/* Authenticated Layout */}
        <Route element={<ProtectedRoute />}>
          {/* Full-screen phone editor: deliberately outside AppLayout so the desktop sidebar never renders on it. */}
          <Route path="/projects/:id/mobile-design" element={<MobileDesignPage />} />
          <Route element={<AppLayout />}>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/leads" element={<LeadsPage />} />
            <Route path="/clients" element={<ClientsPage />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/projects/new" element={<CreateProjectWizard />} />
            <Route path="/projects/:id/design" element={<DesignStudioPage />} />
            <Route path="/projects/:id/design/customize/:itemId" element={<CustomizeItemPage />} />
            <Route path="/projects/:id/pricing" element={<PricingPage />} />
            <Route path="/projects/:id/quotation" element={<QuotationPreviewPage />} />
            <Route path="/quotations" element={<QuotationPreviewPage />} />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/inventory" element={<InventoryPage />} />
            <Route path="/evaluation" element={<EvaluationPage />} />
            <Route path="/reports" element={<ReportsPage />} />

          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
      </Suspense>
    </BrowserRouter>
  );
};

export default App;
