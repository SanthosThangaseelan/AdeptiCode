import React, { useState, useEffect } from "react";
import { useAuth } from "../contexts/AuthContext";
import { motion } from "framer-motion";
import LoadingSpinner from "../components/LoadingSpinner";
import {
  CalendarDaysIcon,
  ClockIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  ArrowPathIcon,
  PlusIcon,
  FireIcon,
  TrophyIcon,
} from "@heroicons/react/24/outline";
import api from "../services/api";

export default function Schedule() {
  const { user } = useAuth();
  const [schedule, setSchedule] = useState([]);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split("T")[0]);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [stats, setStats] = useState({ completed: 0, total: 0, streak: 7 });

  useEffect(() => { load(); }, [selectedDate]);

  async function load() {
    setLoading(true);
    try {
      const r = await api.get(`/schedule/user/${user.id}`, { params: { date: selectedDate }});
      const list = r.data.schedule_by_date[selectedDate] || [];
      setSchedule(list);
      setStats({
        completed: list.filter(x => x.completed).length,
        total: list.length,
        streak: 7, // mock
      });
    } catch {
      const mock = [
        { id:1, concept_name:"JavaScript ES6", priority:"High", reason:"Low mastery", completed:false },
        { id:2, concept_name:"CSS Grid", priority:"Medium", reason:"Continue practicing", completed:true },
        { id:3, concept_name:"React Hooks", priority:"High", reason:"High uncertainty", completed:false },
      ];
      setSchedule(mock);
      setStats({ completed:1, total:3, streak:7 });
    }
    setLoading(false);
  }

  async function generateSchedule() {
    setGenerating(true);
    try {
      const r = await api.post("/schedule/generate",{ date:selectedDate, max_concepts:5 });
      setSchedule(r.data.schedule);
      load();
    } catch {
      alert("Failed to generate schedule");
    }
    setGenerating(false);
  }

  async function toggle(id) {
    try { await api.put(`/schedule/complete/${id}`); } catch {}
    setSchedule(prev => prev.map(i => (i.id===id ? {...i,completed:!i.completed}:i)));
    setStats(s => ({...s, completed: s.completed + 1 }));
  }

  const next7 = [...Array(7)].map((_,i)=>{
    const d = new Date();
    d.setDate(d.getDate()+i);
    return {
      key: d.toISOString().split("T")[0],
      label: d.toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric"})
    };
  });

  if (loading) return (
    <div className="flex items-center justify-center" style={{height: '50vh'}}>
      <div className="text-gray-500">Loading schedule...</div>
    </div>
  );

  return (
    <div className="my-6 max-w-4xl mx-auto px-4">

      {/* HEADER */}
      <motion.div initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} className="text-center mb-4">
        <h1 className="text-2xl font-semibold text-primary">📅 Learning Schedule</h1>
        <p className="text-sm text-gray-500 mb-0">Daily AI-guided learning plan</p>
      </motion.div>

      {/* STATS */}
      <div className="grid grid-cols-3 gap-3 mb-4">
        <StatCard icon={<TrophyIcon className="w-5 h-5" />} label="Today" value={`${stats.completed}/${stats.total}`} />
        <StatCard icon={<FireIcon className="w-5 h-5" />} label="Streak" value={`${stats.streak} days`} />
        <StatCard icon={<CalendarDaysIcon className="w-5 h-5" />} label="Completion" value={`${Math.round((stats.completed/stats.total||0)*100)}%`} />
      </div>

      {/* DATE PICKER */}
  <div className="bg-white rounded shadow p-4 mb-4 border border-transparent">
        <div className="mb-3 flex flex-wrap gap-2">
          {next7.map(d=>(
            <button key={d.key} className={`px-3 py-1 rounded ${selectedDate===d.key? 'bg-indigo-600 text-white':'bg-gray-100 dark:bg-slate-700'}`} onClick={()=>setSelectedDate(d.key)}>
              {d.label}
            </button>
          ))}
        </div>

            <button onClick={generateSchedule} disabled={generating} className="bg-primary text-white px-4 py-2 rounded">
          {generating ? 'Generating...' : (<><ArrowPathIcon className="inline-block mr-2"/> Generate Schedule</>)}
        </button>
      </div>

      {/* LIST */}
      <div className="mb-6">
        {schedule.map((item,i)=>(
          <motion.div key={i} initial={{opacity:0,y:8}} animate={{opacity:1,y:0}} className={`mb-3 rounded ${item.completed? 'opacity-60' : ''}`}>
            <div className="bg-white rounded shadow p-4 flex items-start gap-4 border border-transparent">
              <input type="checkbox" checked={item.completed} onChange={()=>toggle(item.id)} className="mt-1" />

                <div className="flex-1">
                <div className="flex justify-between items-start">
                    <h5 className={`mb-1 ${item.completed? 'line-through text-gray-500' : ''}`}>{item.concept_name}</h5>
                  <small className="text-gray-500 flex items-center gap-1"><ClockIcon className="w-4 h-4"/> 30 mins</small>
                </div>

                <p className="text-gray-500 text-sm mb-2">{item.reason}</p>

                <div className="flex gap-2">
                  <MiniBtn label="Quiz" emoji="❓" to="/quiz"/>
                  <MiniBtn label="Practice" emoji="💻" to="/practice"/>
                  <MiniBtn label="Explain" emoji="🤖" to="/tutor"/>
                </div>
              </div>

                <div>
                <span className={`px-2 py-1 rounded-full text-xs ${item.priority==="High"? 'bg-red-100 text-red-700': item.priority==="Medium"? 'bg-yellow-100 text-yellow-700':'bg-primary/10 text-primary'}`}>{item.priority}</span>
              </div>
            </div>
          </motion.div>
        ))}

        {!schedule.length && (
          <div className="text-center py-8">
            <CalendarDaysIcon className="mx-auto mb-2" style={{width:56,height:56,color:'#adb5bd'}}/>
            <p className="text-gray-500 mb-3">No schedule yet for this day.</p>
            <button onClick={generateSchedule} className="bg-indigo-600 text-white px-4 py-2 rounded"><PlusIcon className="inline-block mr-2"/> Generate Schedule</button>
          </div>
        )}
      </div>
    </div>
  );
}

/* UI helpers */
const StatCard = ({icon,label,value}) => (
  <motion.div initial={{opacity:0,y:10}} animate={{opacity:1,y:0}}>
    <div className="bg-indigo-600 text-white rounded p-3">
      <div className="flex items-center gap-3">
        <div>{icon}</div>
        <div>
          <p className="mb-0 text-xs opacity-80">{label}</p>
          <p className="mb-0 text-lg font-semibold">{value}</p>
        </div>
      </div>
    </div>
  </motion.div>
);

const MiniBtn = ({label,emoji,to}) => (
  <button onClick={()=>window.location.href=to} className="text-start bg-gray-50 dark:bg-slate-700 rounded px-3 py-1">{emoji} {label}</button>
);
