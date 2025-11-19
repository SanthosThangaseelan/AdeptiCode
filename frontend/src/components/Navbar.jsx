import React, { useState, useRef, useEffect } from "react";
import { useAuth } from "../contexts/AuthContext";

export default function TopNavbar() {
  const { user, logout } = useAuth();
  const [showNotif, setShowNotif] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const notifRef = useRef();
  const userRef = useRef();

  useEffect(() => {
    function onDoc(e) {
      if (notifRef.current && !notifRef.current.contains(e.target)) setShowNotif(false);
      if (userRef.current && !userRef.current.contains(e.target)) setShowUserMenu(false);
    }
    document.addEventListener("click", onDoc);
    return () => document.removeEventListener("click", onDoc);
  }, []);

  if (!user) return null;

  const notifications = [
    { id: 1, message: "New quiz available!", time: "2m ago" },
    { id: 2, message: "Streak: 7 days 🔥", time: "1h ago" },
  ];

  return (
    <header className="sticky top-0 z-40 bg-white border-b">
      <div className="max-w-full mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex h-14 items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="text-2xl font-bold text-indigo-600">EduAI</div>
            <div className="text-sm text-gray-500">Learning</div>
          </div>

          <div className="flex items-center gap-3">
            {/* Notifications */}
            <div className="relative" ref={notifRef}>
              <button onClick={() => setShowNotif(s => !s)} className="relative p-2 rounded hover:bg-gray-100">
                <span className="text-xl">🔔</span>
                <span className="absolute -top-0.5 -right-1 inline-flex items-center justify-center px-1.5 py-0.5 text-xs font-semibold leading-none text-white bg-red-600 rounded-full">{notifications.length}</span>
              </button>

              {showNotif && (
                <div className="absolute right-0 mt-2 w-72 bg-white border rounded shadow-lg overflow-hidden">
                  <div className="px-3 py-2 text-sm font-semibold">Notifications</div>
                  <div className="divide-y">
                    {notifications.map(n => (
                      <div key={n.id} className="px-3 py-2 text-sm">
                        <div className="font-medium">{n.message}</div>
                        <div className="text-xs text-gray-400">{n.time}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* User menu */}
            <div className="relative" ref={userRef}>
              <button onClick={() => setShowUserMenu(s => !s)} className="flex items-center gap-2 bg-indigo-600 text-white rounded-full w-9 h-9 justify-center">
                {user.name?.[0]?.toUpperCase() ?? "U"}
              </button>

              {showUserMenu && (
                <div className="absolute right-0 mt-2 w-48 bg-white border rounded shadow">
                  <div className="px-3 py-2 text-sm font-semibold">{user.name}</div>
                  <div className="px-3 py-1 text-xs text-gray-500">{user.email}</div>
                  <div className="border-t" />
                  <button className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50">Profile</button>
                  <button onClick={logout} className="w-full text-left px-3 py-2 text-sm text-red-600 hover:bg-gray-50">Logout</button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
