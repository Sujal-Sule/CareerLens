import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Jobs from './pages/Jobs';
import JobDetail from './pages/JobDetail';
import Login from './pages/Login';
import Profile from './pages/Profile';
import Readiness from './pages/Readiness';
import Assessments from './pages/Assessments';
import Interviews from './pages/Interviews';
import Intelligence from './pages/Intelligence';
import LandingPage from './landing/LandingPage';
import PrivacyPolicy from './pages/PrivacyPolicy';
import TermsOfService from './pages/TermsOfService';
import ExtensionDownload from './pages/ExtensionDownload';
import { SocketProvider } from './context/SocketContext';

const ScrollToTop = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
};

// Simple guard to check if user has a token
const ProtectedRoute = ({ children }) => {
  const token = localStorage.getItem('token');
  const isAuthenticated = Boolean(token && token !== 'undefined' && token !== 'null');
  return isAuthenticated ? children : <Navigate to="/login" />;
};

function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<Login />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/terms" element={<TermsOfService />} />
        <Route path="/extension" element={<ExtensionDownload />} />
        
        <Route element={
          <ProtectedRoute>
            <SocketProvider>
              <Layout />
            </SocketProvider>
          </ProtectedRoute>
        }>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/jobs" element={<Jobs />} />
          <Route path="/jobs/:id" element={<JobDetail />} />
          <Route path="/readiness" element={<Readiness />} />
          <Route path="/assessments" element={<Assessments />} />
          <Route path="/interviews" element={<Interviews />} />
          <Route path="/intelligence" element={<Intelligence />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="*" element={<div style={{padding: '24px'}}>Page not found</div>} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
