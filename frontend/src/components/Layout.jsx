import React from "react";
import { Link, useLocation } from "react-router-dom";
import Navbar from "./Navbar";
import Sidebar from "./Sidebar";

export default function Layout({ children }) {
  const location = useLocation();
  
  const menu = [
    { path: "/dashboard", label: "Dashboard" },
    { path: "/tracks", label: "Learning Tracks" },
    { path: "/quiz", label: "Quiz" },
    { path: "/practice", label: "Practice" },
    { path: "/tutor", label: "AI Tutor" },
    { path: "/mastery", label: "Mastery" },
    { path: "/schedule", label: "Schedule" },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <div className="flex">
        <Sidebar />

        <main className="flex-1 p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
