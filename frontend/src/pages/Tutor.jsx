import React, { useState } from "react";
import { motion } from "framer-motion";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useEffect } from "react";
import LoadingSpinner from "../components/LoadingSpinner";
import {
  AcademicCapIcon,
  SparklesIcon,
  ClockIcon,
  BookOpenIcon,
  LightBulbIcon,
  QuestionMarkCircleIcon,
  PaperAirplaneIcon
} from "@heroicons/react/24/outline";
import api from "../services/api";

export default function Tutor() {
  const [topic, setTopic] = useState("");
  const [instruction, setInstruction] = useState("");
  const [difficulty, setDifficulty] = useState("Beginner");
  const [explanation, setExplanation] = useState("");
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState([]);

  const quickTopics = [
    "JavaScript Closures",
    "CSS Flexbox",
    "React Hooks",
    "Python Decorators",
    "Database Normalization",
    "Async/Await",
    "Git Branching",
    "API Design"
  ];

  const guidance = [
    "Explain with practical examples",
    "Show common mistakes",
    "Explain how it works internally",
    "Real-world use case",
    "Best practices",
  ];

  const sendQuery = async () => {
    if (!topic.trim()) return alert('Enter a topic');
    setLoading(true);
    try {
      const r = await api.post('/tutor/explain', { topic, instruction: instruction || undefined, difficulty });
      setExplanation(r.data.explanation);
      setHistory(prev => [{ id: Date.now(), topic, instruction, difficulty, timestamp: new Date(), text: r.data.explanation }, ...prev.slice(0,9)]);
    } catch (e) {
      setExplanation(`### ${topic}\nThe AI couldn't fetch, try again later.`);
    }
    setLoading(false);
  };

  return (
    <div className="my-6 max-w-6xl mx-auto px-4">
      {/* Heading */}
      <motion.div initial={{opacity:0,y:15}} animate={{opacity:1,y:0}} className="text-center mb-4">
        <h1 className="text-2xl font-semibold text-primary">🤖 AI Tutor</h1>
        <p className="text-sm text-gray-500 mb-0">Learn any concept with smart explanations</p>
      </motion.div>

      <div className="grid grid-cols-12 gap-6">
        {/* LEFT PANEL */}
        <div className="col-span-12 lg:col-span-3 space-y-4">
          <div className="bg-white rounded shadow p-4 border border-transparent">
            <h5 className="mb-3 flex items-center gap-2"><SparklesIcon className="w-5 h-5"/> Ask AI Tutor</h5>
            <input className="w-full border rounded p-2 mb-2" placeholder="Topic (e.g. React Hooks)…" value={topic} onChange={e=>setTopic(e.target.value)} />
            <textarea className="w-full border rounded p-2 mb-2" rows={3} placeholder="Any specific instruction?" value={instruction} onChange={e=>setInstruction(e.target.value)} />

            <div className="mb-3">
              {[
                "Beginner",
                "Intermediate",
                "Advanced",
              ].map(l => (
                <button key={l} className={`px-3 py-1 rounded mr-2 mb-2 ${difficulty===l? 'bg-primary text-white':'bg-gray-100'}`} onClick={()=>setDifficulty(l)}>{l}</button>
              ))}
            </div>

            <button onClick={sendQuery} disabled={loading} className="w-full bg-primary text-white py-2 rounded">{loading?"Thinking...":"Explain"}</button>
          </div>

          <div className="bg-white rounded shadow p-4 border border-transparent">
            <p className="font-semibold text-sm mb-2">Quick Topics</p>
            <div className="grid grid-cols-2 gap-2">
              {quickTopics.map((q,i)=>(
                <button key={i} className="text-start bg-gray-50 dark:bg-slate-700 rounded p-2" onClick={()=>setTopic(q)}>{q}</button>
              ))}
            </div>
          </div>

          <div className="bg-white rounded shadow p-4 border border-transparent">
            <p className="font-semibold text-sm">Ask like this 👇</p>
            <div className="space-y-2 mt-2">
              {guidance.map((g,i)=>(
                <button key={i} className="w-full text-left p-2 rounded bg-gray-50 dark:bg-slate-700" onClick={()=>setInstruction(g)}>💡 {g}</button>
              ))}
            </div>
          </div>
        </div>

        {/* MAIN ANSWER PANEL */}
        <div className="col-span-12 lg:col-span-6">
          <div className="bg-white rounded shadow h-full p-4 border border-transparent">
            {explanation ? (
              <>
                <div className="flex items-center gap-2 mb-3">
                  <AcademicCapIcon className="w-5 h-5" />
                  <h5 className="mb-0">Explanation</h5>
                </div>
                <div className="markdown-content text-gray-600 dark:text-gray-300">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{explanation}</ReactMarkdown>
                </div>
              </>
            ) : (
              <div className="text-center py-12 text-gray-500">
                <AcademicCapIcon className="mx-auto mb-3" style={{width:56,height:56,color:'#adb5bd'}}/>
                <div>Ask something to begin!</div>
              </div>
            )}
          </div>
        </div>

        {/* HISTORY */}
        <div className="col-span-12 lg:col-span-3">
          <div className="bg-white rounded shadow p-4 border border-transparent">
            <h6 className="font-semibold flex items-center gap-2"><ClockIcon className="w-4 h-4"/> Recent</h6>
            {history.length ? (
              <div style={{maxHeight: 320, overflowY: 'auto'}} className="mt-3 space-y-2">
                {history.map(h=>(
                  <div key={h.id} className="p-2 bg-gray-50 dark:bg-slate-700 rounded cursor-pointer" onClick={()=>setExplanation(h.text)}>
                    <div className="font-medium truncate">{h.topic}</div>
                    <div className="text-sm text-gray-500 truncate">{h.instruction}</div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-500">No queries yet</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
  }

