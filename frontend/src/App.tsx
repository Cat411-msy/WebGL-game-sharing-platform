import { useEffect, useState } from 'react';
import { BrowserRouter as Router, Navigate, Route, Routes } from 'react-router-dom';
import { AUTH_SESSION_INVALIDATED_EVENT } from './api';
import { Navbar } from './components/Navbar';
import { AdminPage } from './pages/AdminPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { GameDetailPage } from './pages/GameDetailPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { PreheatPreviewPage } from './pages/PreheatPreviewPage';
import { UploadPage } from './pages/UploadPage';
import { User, UserRole } from './types';

const USE_MOCK = false;

const readStoredUser = (): User | null => {
  const token = localStorage.getItem('token');
  const user = localStorage.getItem('user');
  if (!token || !user) return null;
  try {
    const parsed = JSON.parse(user) as User;
    if (!['student', 'teacher', 'superadmin'].includes(parsed.role)) return null;
    return { ...parsed, mustChangePassword: Boolean(parsed.mustChangePassword) };
  } catch {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    return null;
  }
};

interface ProtectedRouteProps {
  user: User | null;
  roles?: UserRole[];
  children: React.ReactNode;
}

function ProtectedRoute({ user, roles, children }: ProtectedRouteProps) {
  if (!user) return <Navigate to="/login" replace />;
  if (user.mustChangePassword) return <Navigate to="/change-password" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setUser(readStoredUser());
    setLoading(false);

    const syncSession = () => setUser(readStoredUser());
    const clearSession = () => setUser(null);
    window.addEventListener('popstate', syncSession);
    window.addEventListener(AUTH_SESSION_INVALIDATED_EVENT, clearSession);
    return () => {
      window.removeEventListener('popstate', syncSession);
      window.removeEventListener(AUTH_SESSION_INVALIDATED_EVENT, clearSession);
    };
  }, []);

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <div className="min-h-screen bg-gray-50">
        <Navbar user={user} onLogout={handleLogout} />
        <Routes>
          <Route
            path="/login"
            element={
              user
                ? <Navigate to={user.mustChangePassword ? '/change-password' : '/'} replace />
                : <LoginPage onLoginSuccess={setUser} useMock={USE_MOCK} />
            }
          />
          <Route
            path="/change-password"
            element={
              user
                ? user.mustChangePassword
                  ? <ChangePasswordPage user={user} onPasswordChanged={setUser} />
                  : <Navigate to="/" replace />
                : <Navigate to="/login" replace />
            }
          />
          <Route path="/" element={<HomePage user={user} useMock={USE_MOCK} />} />
          <Route path="/game/preheat/:id" element={<PreheatPreviewPage user={user} useMock={USE_MOCK} />} />
          <Route path="/game/:id" element={<GameDetailPage user={user} useMock={USE_MOCK} />} />
          <Route
            path="/upload"
            element={
              <ProtectedRoute user={user} roles={['student']}>
                <UploadPage user={user} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute user={user} roles={['teacher', 'superadmin']}>
                <AdminPage user={user} useMock={USE_MOCK} />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </Router>
  );
}

export default App;
