import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { motion } from "framer-motion";
import { EyeIcon, EyeSlashIcon } from "@heroicons/react/24/outline";

export default function Login() {
  const [formData, setFormData] = useState({ email: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();

  const handleChange = (e) =>
    setFormData({ ...formData, [e.target.name]: e.target.value });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    const result = await login(formData.email, formData.password);

    if (result.success) {
      navigate("/dashboard");
    } else {
      setError(result.error);
    }

    setLoading(false);
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 bg-bg text-gray-900">
      <motion.div initial={{ opacity: 0, y: 25 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }} className="w-full max-w-md">
        <div className="bg-white rounded-lg shadow-md p-6 border border-transparent">
          <div className="text-center mb-4">
            <h3 className="text-xl font-bold text-primary">Welcome Back 👋</h3>
            <p className="text-sm text-gray-500 mb-0">Continue your learning journey</p>
          </div>

          {error && (
            <div className="text-sm text-red-600 mb-3">{error}</div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="mb-3">
              <label className="text-sm block mb-1">Email address</label>
              <input type="email" name="email" placeholder="Enter your email" value={formData.email} onChange={handleChange} required className="w-full border border-slate-200 rounded p-2 focus:outline-none focus:ring-2 focus:ring-primary/30" />
            </div>

            <div className="mb-3">
              <label className="text-sm block mb-1">Password</label>
              <div className="relative">
                <input type={showPassword ? 'text' : 'password'} name="password" placeholder="Enter your password" value={formData.password} onChange={handleChange} required className="w-full border border-slate-200 rounded p-2 focus:outline-none focus:ring-2 focus:ring-primary/30" />
                <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-2 top-2 text-gray-500">
                  {showPassword ? <EyeSlashIcon className="w-4 h-4"/> : <EyeIcon className="w-4 h-4"/>}
                </button>
              </div>
              <div className="text-right mt-1"><button type="button" className="text-sm text-primary">Forgot password?</button></div>
            </div>

            <button type="submit" className="w-full bg-primary text-white py-2 rounded hover:opacity-95" disabled={loading}>{loading ? 'Signing in...' : 'Sign In'}</button>
          </form>

          <div className="flex items-center gap-3 my-4">
            <div className="flex-1 border-t border-slate-200" />
            <div className="text-sm text-gray-500">OR</div>
            <div className="flex-1 border-t border-slate-200" />
          </div>

          <button className="w-full bg-white border border-slate-200 py-2 rounded mb-2 flex items-center justify-center gap-2">
            <img src="https://www.svgrepo.com/show/475656/google-color.svg" alt="Google" style={{width:18}} /> Continue with Google
          </button>

          <div className="text-center text-sm text-gray-500 mt-3">Don’t have an account? <Link to="/signup" className="text-primary">Sign up</Link></div>
        </div>
      </motion.div>
    </div>
  );
}
