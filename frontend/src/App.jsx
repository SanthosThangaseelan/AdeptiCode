// src/App.jsx
import React, { useEffect } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  useNavigate,
} from "react-router-dom";
import { AuthProvider, useAuth } from "./contexts/AuthContext";

import Navbar from "./components/Navbar";
import Sidebar from "./components/Sidebar";
import LoadingSpinner from "./components/LoadingSpinner";
import Layout from "./components/Layout";

// Pages
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import Dashboard from "./pages/Dashboard";
import Tracks from "./pages/Tracks";
import Quiz from "./pages/Quiz";
import Practice from "./pages/Practice";
import Tutor from "./pages/Tutor";
import Mastery from "./pages/Mastery";
import Schedule from "./pages/Schedule";

import { motion, AnimatePresence } from "framer-motion";
import "./App.css";

// ✅ Protected Route
function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingSpinner />;
  return user ? children : <Navigate to="/login" replace />;
}

// ✅ Public Route (block access if logged in)
function PublicRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingSpinner />;
  return user ? <Navigate to="/" replace /> : children;
}

// ✅ Layout with Navbar + Sidebar
function AppLayout({ children }) {
  // Use the existing bootstrap-based Layout component to render
  // the navbar + sidebar + content area so we avoid Tailwind layout classes.
  return (
    <Layout>
      <motion.div
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -10 }}
        transition={{ duration: 0.2 }}
      >
        <AnimatePresence mode="wait">{children}</AnimatePresence>
      </motion.div>
    </Layout>
  );
}

// ✅ Smart redirect after login
function SmartRedirect() {
  const { user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!user) return;

    fetch(`http://localhost:4000/tracks/current/${user.id}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
    })
      .then((res) => res.json())
      .then((data) => {
        if (!data?.currentTrack) navigate("/tracks");
        else navigate("/dashboard");
      })
      .catch(() => navigate("/tracks"));
  }, [user, navigate]);

  return <LoadingSpinner />;
}

function App() {
  return (
    <div className="App">
      <AuthProvider>
        <Router>
          <Routes>
            {/* ✅ Public */}
            <Route
              path="/login"
              element={
                <PublicRoute>
                  <Login />
                </PublicRoute>
              }
            />
            <Route
              path="/signup"
              element={
                <PublicRoute>
                  <Signup />
                </PublicRoute>
              }
            />

            {/* ✅ After login auto-decide (new user → Tracks, old user → Dashboard) */}
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <SmartRedirect />
                </ProtectedRoute>
              }
            />

            {/* ✅ Private Pages */}
            {[
              { path: "/dashboard", component: <Dashboard /> },
              { path: "/tracks", component: <Tracks /> },
              { path: "/quiz", component: <Quiz /> },
              { path: "/practice", component: <Practice /> },
              { path: "/tutor", component: <Tutor /> },
              { path: "/mastery", component: <Mastery /> },
              { path: "/schedule", component: <Schedule /> },
            ].map(({ path, component }) => (
              <Route
                key={path}
                path={path}
                element={
                  <ProtectedRoute>
                    <AppLayout>{component}</AppLayout>
                  </ProtectedRoute>
                }
              />
            ))}

            {/* ✅ Catch-All */}
            <Route path="*" element={<Navigate to="/" replace />} />
            <Route
  path="/dashboard"
  element={
    <ProtectedRoute>
      <Layout><Dashboard /></Layout>
    </ProtectedRoute>
  }
/>
          </Routes>
        </Router>
      </AuthProvider>
    </div>
  );
}

export default App;
