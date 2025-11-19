import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { motion } from "framer-motion";
import { EyeIcon, EyeSlashIcon, CheckIcon } from "@heroicons/react/24/outline";

export default function Signup() {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
    domain: "webdev",
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const { signup } = useAuth();
  const navigate = useNavigate();

  const domains = [
    { value: "webdev", label: "Web Development", icon: "🌐", desc: "Frontend + Backend" },
    { value: "python", label: "Python Programming", icon: "🐍", desc: "Automation + Data" },
    { value: "algorithms", label: "Data Structures & Algorithms", icon: "🧮", desc: "Problem Solving" },
    { value: "ml", label: "Machine Learning", icon: "🤖", desc: "AI & Deep Learning" },
  ];

  const passwordRequirements = [
    { text: "At least 6 characters", met: formData.password.length >= 6 },
    { text: "Contains uppercase", met: /[A-Z]/.test(formData.password) },
    { text: "Contains lowercase", met: /[a-z]/.test(formData.password) },
    { text: "Contains number", met: /\d/.test(formData.password) },
  ];

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (formData.password !== formData.confirmPassword) {
      setError("Passwords do not match");
      return;
    }

    if (!passwordRequirements.every((r) => r.met)) {
      setError("Please satisfy password rules");
      return;
    }

    setLoading(true);
    const { confirmPassword, ...signupData } = formData;
    const result = await signup(signupData);

    if (result.success) navigate("/dashboard");
    else setError(result.error);

    setLoading(false);
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <motion.div initial={{ opacity: 0, y: 25 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }} className="w-full max-w-3xl">
        <div className="bg-white shadow-lg rounded p-6 border border-transparent">
          <div className="text-center mb-4">
            <h3 className="text-xl font-bold text-primary">Create Account 🚀</h3>
            <p className="text-sm text-gray-500 mb-3">Start your AI-powered learning journey</p>
          </div>

          {error && (<div className="text-sm text-red-600 mb-3">{error}</div>)}

          <form onSubmit={handleSubmit}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-sm">Full Name</label>
                <input type="text" placeholder="Enter your name" value={formData.name} onChange={(e)=>setFormData({...formData, name: e.target.value})} required className="w-full border rounded p-2" />
              </div>

              <div>
                <label className="text-sm">Email</label>
                <input type="email" placeholder="name@email.com" value={formData.email} onChange={(e)=>setFormData({...formData, email: e.target.value})} required className="w-full border rounded p-2" />
              </div>
            </div>

            <div className="my-4">
              <label className="text-sm">Learning Domain</label>
              <div className="flex flex-wrap gap-2 mt-2">
                {domains.map(d => (
                  <button key={d.value} type="button" className={`text-start p-3 rounded ${formData.domain===d.value? 'bg-primary text-white':'bg-gray-100'}`} onClick={()=>setFormData({...formData, domain: d.value})}>
                    <div className="flex items-start gap-2">
                      <div style={{fontSize:20}}>{d.icon}</div>
                      <div>
                        <div className="font-medium">{d.label}</div>
                        <div className="text-sm text-gray-500">{d.desc}</div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-sm">Password</label>
                <div className="relative">
                  <input type={showPassword? 'text':'password'} placeholder="Choose a strong password" value={formData.password} onChange={(e)=>setFormData({...formData, password: e.target.value})} required className="w-full border rounded p-2" />
                  <button type="button" className="absolute right-2 top-2 text-gray-500" onClick={()=>setShowPassword(!showPassword)}>{showPassword? <EyeSlashIcon className="w-4 h-4"/>:<EyeIcon className="w-4 h-4"/>}</button>
                </div>

                <div className="mt-2 space-y-1">
                  {passwordRequirements.map((r,i)=>(
                    <div key={i} className={`flex gap-2 text-sm ${r.met? 'text-green-600':'text-gray-500'}`}>
                      <CheckIcon className={`w-4 h-4 ${r.met? 'text-green-600':'text-gray-400'}`} />
                      <div>{r.text}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-sm">Confirm Password</label>
                <div className="relative">
                  <input type={showConfirmPassword? 'text':'password'} placeholder="Re-enter password" value={formData.confirmPassword} onChange={(e)=>setFormData({...formData, confirmPassword: e.target.value})} required className="w-full border rounded p-2" />
                  <button type="button" className="absolute right-2 top-2 text-gray-500" onClick={()=>setShowConfirmPassword(!showConfirmPassword)}>{showConfirmPassword? <EyeSlashIcon className="w-4 h-4"/>:<EyeIcon className="w-4 h-4"/>}</button>
                </div>
              </div>
            </div>

            <div className="mt-4">
              <button type="submit" className="w-full bg-indigo-600 text-white py-2 rounded" disabled={loading}>{loading? 'Creating account...':'Create Account'}</button>
            </div>
          </form>

          <div className="text-center text-sm text-gray-500 mt-3">Already have an account? <Link to="/login" className="text-indigo-600">Sign in</Link></div>
        </div>
      </motion.div>
    </div>
  );
}
