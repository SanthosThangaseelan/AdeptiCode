import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import api from "../services/api";
import LoadingSpinner from "../components/LoadingSpinner";

function Dashboard() {
  const { user } = useAuth();
  const [currentTrack, setCurrentTrack] = useState(null);
  const [predictions, setPredictions] = useState([]);
  const [loading, setLoading] = useState(true);

  const stats = {
    streak: 7,
    totalQuizzes: 25,
    averageScore: 87,
    studyTime: 42,
  };

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const trackRes = await api.get(`/tracks/current/${user.id}`);
      setCurrentTrack(trackRes.data.currentTrack);

      const predRes = await api.get(`/predictions/${user.id}`);
      setPredictions(predRes.data.predictions || []);
    } catch (e) {
      // fallback mock
      setCurrentTrack({
        id: 1,
        name: "Full Stack Web Development",
        current_day: 3,
        completion_percentage: 30,
        currentModule: {
          module_name: "Advanced CSS & Layouts",
          content_summary: "Master Flexbox, Grid, responsive design",
        },
      });

      setPredictions([
        { concept_id: 1, concept_name: "HTML Basics", mastery_prob: 0.85 },
        { concept_id: 2, concept_name: "CSS Fundamentals", mastery_prob: 0.65 },
        { concept_id: 3, concept_name: "JavaScript Basics", mastery_prob: 0.45 },
      ]);
    }

    setLoading(false);
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center p-8">
        <LoadingSpinner />
      </div>
    );
  }

  return (
    <div className="p-4 max-w-6xl mx-auto">

      {/* HEADER */}
      <h3 className="text-2xl font-semibold">Welcome back, {user.name} 👋</h3>
      <p className="text-gray-500 mb-6">Keep learning and growing daily.</p>

      {/* Stats */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        {[
          { label: "Streak", value: `${stats.streak} days` },
          { label: "Avg Score", value: `${stats.averageScore}%` },
          { label: "Quizzes", value: stats.totalQuizzes },
          { label: "Study Time", value: `${stats.studyTime}h` },
        ].map((s, i) => (
          <div key={i} className="bg-white dark:bg-slate-800 p-4 rounded shadow text-center">
            <div className="text-sm text-gray-500">{s.label}</div>
            <div className="text-xl font-semibold mt-2">{s.value}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-12 gap-6">
        {/* Current Track */}
        <div className="col-span-12 lg:col-span-8">
          <div className="bg-white dark:bg-slate-800 p-4 rounded shadow">
            <h5 className="font-semibold mb-3">📚 Current Learning Track</h5>

            {currentTrack ? (
              <>
                <p className="font-semibold text-indigo-600">{currentTrack.name}</p>

                <div className="w-full bg-gray-200 dark:bg-slate-700 h-2 rounded mb-3 overflow-hidden">
                  <div className="h-2 bg-indigo-600" style={{width: `${currentTrack.completion_percentage}%`}} />
                </div>

                <div className="bg-gray-50 dark:bg-slate-700 rounded p-3">
                  <strong>
                    Day {currentTrack.current_day}: {" "}
                    {currentTrack.currentModule?.module_name}
                  </strong>
                  <p className="text-sm text-gray-500 mb-3">
                    {currentTrack.currentModule?.content_summary}
                  </p>

                  <div className="flex gap-2">
                    <Link to="/quiz" className="px-3 py-1 bg-indigo-600 text-white rounded">Take Quiz</Link>
                    <Link to="/practice" className="px-3 py-1 bg-gray-100 dark:bg-slate-700 rounded">Practice</Link>
                  </div>
                </div>
              </>
            ) : (
              <div className="text-center py-6">
                <p className="text-gray-500">No track selected yet.</p>
                <Link to="/tracks" className="mt-2 inline-block px-3 py-1 bg-indigo-600 text-white rounded">Choose Track</Link>
              </div>
            )}
          </div>
        </div>

        {/* Mastery */}
        <div className="col-span-12 lg:col-span-4">
          <div className="bg-white dark:bg-slate-800 p-4 rounded shadow">
            <h5 className="font-semibold mb-3">📊 Mastery Progress</h5>

            {predictions.map((p, i) => (
              <div key={i} className="mb-3">
                <div className="flex justify-between text-sm mb-1">
                  <span>{p.concept_name}</span>
                  <span>{Math.round(p.mastery_prob * 100)}%</span>
                </div>
                <div className="w-full bg-gray-200 dark:bg-slate-700 h-2 rounded overflow-hidden">
                  <div className="h-2" style={{width: `${p.mastery_prob * 100}%`, background: p.mastery_prob >= 0.8 ? '#16a34a' : p.mastery_prob >= 0.6 ? '#f59e0b' : '#ef4444'}} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <h5 className="font-semibold mt-6 mb-2">⚡ Quick Actions</h5>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { name: "Take Quiz", link: "/quiz" },
          { name: "Practice", link: "/practice" },
          { name: "AI Tutor", link: "/tutor" },
          { name: "View Schedule", link: "/schedule" },
        ].map((a, i) => (
          <Link key={i} to={a.link} className="inline-block w-full text-center bg-white dark:bg-slate-800 p-3 rounded shadow">{a.name}</Link>
        ))}
      </div>
    </div>
  );
}

export default Dashboard;
