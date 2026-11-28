import { lazy, Suspense, useEffect } from 'react';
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
import { SocketProvider } from './context/SocketContext';

const LandingPage = lazy(() => import('./landing/LandingPage'));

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
        <Route
          path="/"
          element={
            <Suspense fallback={<div style={{ minHeight: '100vh', background: '#CCD6F0' }} />}>
              <LandingPage />
            </Suspense>
          }
        />
        <Route path="/login" element={<Login />} />
        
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
