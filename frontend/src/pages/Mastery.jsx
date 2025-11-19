import React, { useState, useEffect } from "react";
import { useAuth } from "../contexts/AuthContext";
import { motion } from "framer-motion";
import LoadingSpinner from "../components/LoadingSpinner";
import {
  TrophyIcon,
  ArrowTrendingUpIcon,
  ArrowTrendingDownIcon,
  StarIcon,
  FireIcon,
  ChartBarIcon,
  ClockIcon,
} from "@heroicons/react/24/outline";
import api from "../services/api";

export default function Mastery() {
  const { user } = useAuth();
  const [predictions, setPredictions] = useState([]);
  const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(true);
  const [selectedDomain, setSelectedDomain] = useState("all");
  const [sortBy, setSortBy] = useState("mastery_asc");

  const domains = [
    { value: "all", label: "All Domains", icon: "📚" },
    { value: "webdev", label: "Web Dev", icon: "🌐" },
    { value: "python", label: "Python", icon: "🐍" },
    { value: "algorithms", label: "Algorithms", icon: "🧮" },
    { value: "ml", label: "ML", icon: "🤖" },
  ];

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    try {
      const r = await api.get(`/predictions/${user.id}`);
      setPredictions(r.data.predictions);
      compute(r.data.predictions);
    } catch {
      const m = [
        { concept_id: 1, concept_name: "HTML", mastery_prob: 0.92, uncertainty: 0.05 },
        { concept_id: 2, concept_name: "CSS", mastery_prob: 0.77, uncertainty: 0.12 },
        { concept_id: 3, concept_name: "JS Basics", mastery_prob: 0.59, uncertainty: 0.21 },
        { concept_id: 4, concept_name: "React", mastery_prob: 0.42, uncertainty: 0.25 },
      ];
      setPredictions(m);
      compute(m);
    }
    setLoading(false);
  }

  function compute(list) {
    const mastered = list.filter(x => x.mastery_prob >= 0.8).length;
    const learning = list.filter(x => x.mastery_prob >= 0.5 && x.mastery_prob < 0.8).length;
    const struggling = list.filter(x => x.mastery_prob < 0.5).length;
    const avg = list.reduce((s, x) => s + x.mastery_prob, 0) / (list.length || 1);

    setStats({ total: list.length, mastered, learning, struggling, avg });
  }

  const sorted = [...predictions]
    .filter(p => selectedDomain === "all" || p.concept_name.toLowerCase().includes(selectedDomain))
    .sort((a, b) => {
      if (sortBy === "mastery_asc") return a.mastery_prob - b.mastery_prob;
      if (sortBy === "mastery_desc") return b.mastery_prob - a.mastery_prob;
      return a.concept_name.localeCompare(b.concept_name);
    });

  if (loading) return (
    <div className="flex items-center justify-center" style={{height: '50vh'}}>
      <div className="text-gray-500">Loading mastery...</div>
    </div>
  );

  return (
    <div className="my-6 max-w-5xl mx-auto px-4">

      {/* Header */}
      <motion.div initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} className="text-center mb-4">
        <h1 className="text-2xl font-semibold text-primary">📊 Concept Mastery</h1>
        <p className="text-sm text-gray-500 mb-0">Your skill breakdown & growth insights</p>
      </motion.div>

      {/* Stats Cards */}
      <div className="grid grid-cols-4 gap-3 mb-4">
        <div><StatCard icon={<TrophyIcon/>} label="Mastered" value={stats.mastered} /></div>
        <div><StatCard icon={<ArrowTrendingUpIcon/>} label="Learning" value={stats.learning} /></div>
        <div><StatCard icon={<FireIcon/>} label="Needs Work" value={stats.struggling} /></div>
        <div><StatCard icon={<StarIcon/>} label="Avg Mastery" value={`${Math.round((stats.avg||0) * 100)}%`} /></div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded shadow p-3 mb-4 flex items-center justify-between gap-3 border border-transparent">
        <div>
          {domains.map(d => (
            <button key={d.value} className={`px-3 py-1 mr-2 mb-2 rounded ${selectedDomain===d.value? 'bg-primary text-white':'bg-gray-100'}`} onClick={() => setSelectedDomain(d.value)}>{d.icon} {d.label}</button>
          ))}
        </div>

        <select value={sortBy} onChange={e=>setSortBy(e.target.value)} className="border rounded p-2" style={{width:200}}>
          <option value="mastery_asc">Low to High</option>
          <option value="mastery_desc">High to Low</option>
          <option value="name">A - Z</option>
        </select>
      </div>

      {/* Mastery List */}
      <div>
        {sorted.map((c,i)=>(
          <motion.div key={i} initial={{opacity:0,y:10}} animate={{opacity:1,y:0}} transition={{delay:i*0.05}} className="mb-3">
            <div className="bg-white dark:bg-slate-800 rounded shadow p-4">
              <div className="flex justify-between">
                <h5 className="mb-1">{c.concept_name}</h5>
                <div className="font-semibold">{Math.round(c.mastery_prob*100)}%</div>
              </div>

                <div className="w-full bg-gray-200 dark:bg-slate-700 h-2 rounded my-2 overflow-hidden">
                <div className="h-2 bg-primary" style={{width: `${Math.round(c.mastery_prob*100)}%`}} />
              </div>

              <div className="flex gap-2 mt-2">
                <MiniBtn text="Practice" emoji="📝" path="/practice"/>
                <MiniBtn text="Quiz" emoji="❓" path="/quiz"/>
                <MiniBtn text="Tutor" emoji="🤖" path="/tutor"/>
              </div>
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

/* Small Components */
const StatCard = ({icon,label,value}) => (
  <motion.div initial={{opacity:0,y:10}} animate={{opacity:1,y:0}}>
    <div className="bg-primary text-white rounded p-3">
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

const MiniBtn = ({text,emoji,path}) => (
  <button onClick={()=>window.location.href=path} className="px-3 py-1 bg-gray-50 dark:bg-slate-700 rounded">{emoji} {text}</button>
);
