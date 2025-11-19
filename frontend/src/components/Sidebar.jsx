import React, { useState } from "react";
import { NavLink } from "react-router-dom";
import {
  HouseDoor,
  Book,
  PatchQuestion,
  CodeSlash,
  Mortarboard,
  BarChart,
  Calendar3
} from "react-bootstrap-icons";

const menuItems = [
  { path: "/dashboard", label: "Dashboard", icon: <HouseDoor size={18} /> },
  { path: "/tracks", label: "Learning Tracks", icon: <Book size={18} /> },
  { path: "/quiz", label: "Quiz", icon: <PatchQuestion size={18} /> },
  { path: "/practice", label: "Practice", icon: <CodeSlash size={18} /> },
  { path: "/tutor", label: "AI Tutor", icon: <Mortarboard size={18} /> },
  { path: "/mastery", label: "Mastery", icon: <BarChart size={18} /> },
  { path: "/schedule", label: "Schedule", icon: <Calendar3 size={18} /> },
];

export default function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside className={`fixed left-0 top-14 h-[calc(100vh-3.5rem)] bg-white border-r transition-all ${collapsed? 'w-16':'w-56'}`}>
      <div className="flex flex-col h-full">
        <div className="p-2 flex justify-end">
          <button onClick={() => setCollapsed(!collapsed)} className="p-1 rounded border text-sm">{collapsed ? '▶' : '◀'}</button>
        </div>

        <nav className="flex-1 overflow-auto">
          {menuItems.map((item, i) => (
            <NavLink key={i} to={item.path} className={({isActive}) => `flex items-center gap-3 px-4 py-3 hover:bg-gray-100 ${isActive? 'bg-indigo-600 text-white':''}`}>
              <div className="shrink-0">{item.icon}</div>
              {!collapsed && <div className="text-sm">{item.label}</div>}
            </NavLink>
          ))}
        </nav>

        {!collapsed && (
          <div className="p-3 text-xs text-gray-500 border-t">© 2025 EduAI</div>
        )}
      </div>
    </aside>
  );
}
