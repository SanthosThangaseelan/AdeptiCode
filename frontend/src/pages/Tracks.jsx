import React, { useState, useEffect } from "react";
import { useAuth } from "../contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import toast, { Toaster } from "react-hot-toast";
import api from "../services/api";

import LoadingSpinner from "../components/LoadingSpinner";

export default function Tracks() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [tracks, setTracks] = useState([]);
  const [userTracks, setUserTracks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [enrolling, setEnrolling] = useState(null);
  const [selectedDomain, setSelectedDomain] = useState("all");

  const domains = [
    { value: "all", label: "All" },
    { value: "webdev", label: "Web Dev" },
    { value: "python", label: "Python" },
    { value: "algorithms", label: "DSA" },
    { value: "ml", label: "ML / AI" },
  ];

  const emojis = {
    webdev: "🌐",
    python: "🐍",
    algorithms: "🧠",
    ml: "🤖",
    default: "📘"
  };

  useEffect(() => {
    if (!user?.id) return;
    loadTracks();
  }, [selectedDomain]);

  const loadTracks = async () => {
    try {
      setLoading(true);

      const tracksRes = await api.get("/tracks/list", {
        params: selectedDomain !== "all" ? { domain: selectedDomain } : {},
      });
      setTracks(tracksRes.data.tracks || []);

      const userTracksRes = await api.get(`/tracks/progress/${user.id}`);
      setUserTracks(userTracksRes.data.trackProgress || []);
    } catch {
      toast.error("Failed to load — showing sample data");
      setTracks([
        {
          id: 1,
          name: "Full Stack Web Dev",
          description: "React + Node + DB complete journey",
          domain: "webdev",
          moduleCount: 12,
          difficulty: "Intermediate",
          estimatedHours: 120,
          skills: ["HTML", "React", "Node", "MongoDB"],
          rating: 4.8,
          enrolled: 2847,
        },
      ]);
    }
    setLoading(false);
  };

  const isEnrolled = (id) => userTracks.some((t) => t.id === id);

  const handleEnroll = async (trackId) => {
    try {
      setEnrolling(trackId);
      await api.post("/tracks/select", { track_id: trackId });
      toast.success("Track Selected! ✅ Loading dashboard...");
      setTimeout(() => navigate("/dashboard"), 1200);
    } catch {
      toast.error("Could not enroll");
    }
    setEnrolling(null);
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center p-8">
        <LoadingSpinner />
      </div>
    );
  }

  const filteredTracks = selectedDomain === "all" ? tracks : tracks.filter((t) => t.domain === selectedDomain);

  return (
    <div className="py-6 max-w-6xl mx-auto px-4">
      <Toaster />

      <h3 className="text-center text-2xl font-semibold mb-2">🎯 Select Your Learning Track</h3>
      <p className="text-center text-gray-500 mb-4">Choose a skill path to begin your journey</p>

      {/* Filter Buttons */}
      <div className="flex justify-center mb-6">
        <div className="inline-flex gap-2">
          {domains.map((d) => (
            <button key={d.value} className={`px-3 py-1 rounded ${selectedDomain === d.value ? 'bg-indigo-600 text-white' : 'bg-gray-100 dark:bg-slate-700'}`} onClick={() => setSelectedDomain(d.value)}>{d.label}</button>
          ))}
        </div>
      </div>

      {/* Tracks List */}
      <div className="grid md:grid-cols-2 gap-4">
        {filteredTracks.map((track) => (
          <div key={track.id} className="bg-white dark:bg-slate-800 p-4 rounded shadow h-full">
            <div className="flex items-center mb-2">
              <span style={{ fontSize: 26, marginRight: 8 }}>{emojis[track.domain] || emojis.default}</span>
              <div className="flex-1">
                <h5 className="font-semibold mb-1">{track.name}</h5>
                <div className="flex gap-2">
                  <span className="px-2 py-1 rounded bg-gray-100 text-sm">{track.difficulty}</span>
                  <span className="px-2 py-1 rounded bg-yellow-100 text-sm">⭐ {track.rating}</span>
                </div>
              </div>

              {isEnrolled(track.id) && (
                <span className="px-2 py-1 rounded bg-green-100 text-green-700">✔ Enrolled</span>
              )}
            </div>

            <p className="text-sm text-gray-500">{track.description}</p>

            <div className="mb-2 mt-3">
              {track.skills?.map((s, i) => (
                <span key={i} className="inline-block bg-gray-100 dark:bg-slate-700 text-sm px-2 py-1 rounded mr-1 mb-1">{s}</span>
              ))}
            </div>

            <div className="text-sm text-gray-500 mb-3">📦 {track.moduleCount} modules | ⏱ ~{track.estimatedHours} hrs | 👥 {track.enrolled} learners</div>

            {isEnrolled(track.id) ? (
              <div className="flex gap-2">
                <button onClick={() => navigate("/mastery")} className="w-1/2 px-3 py-2 rounded bg-gray-100 dark:bg-slate-700">View Progress</button>
                <button onClick={() => navigate("/dashboard")} className="w-1/2 px-3 py-2 rounded bg-indigo-600 text-white">Continue ▶</button>
              </div>
            ) : (
              <button className="w-full px-3 py-2 rounded bg-indigo-600 text-white" disabled={enrolling === track.id} onClick={() => handleEnroll(track.id)}>
                {enrolling === track.id ? "Enrolling..." : "Start Learning ▶"}
              </button>
            )}
          </div>
        ))}
      </div>

      {filteredTracks.length === 0 && (
        <p className="text-center text-gray-500 py-4">No tracks found</p>
      )}
    </div>
  );
}
