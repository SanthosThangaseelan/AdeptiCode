import React, { useState, useEffect } from "react";
import { useAuth } from "../contexts/AuthContext";
import { motion } from "framer-motion";
import LoadingSpinner from "../components/LoadingSpinner";
import {
  CodeBracketIcon,
  PlayIcon,
  ArrowPathIcon,
  DocumentTextIcon,
  ClockIcon,
  SparklesIcon,
  LightBulbIcon
} from "@heroicons/react/24/outline";
import api from "../services/api";

export default function Practice() {
  const { user } = useAuth();
  const [tasks, setTasks] = useState([]);
  const [selectedTask, setSelectedTask] = useState(null);
  const [code, setCode] = useState("");
  const [language, setLanguage] = useState("python");
  const [output, setOutput] = useState("");
  const [loading, setLoading] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [submissions, setSubmissions] = useState([]);

  const topics = [
    "Arrays", "Loops", "Functions", "Conditionals",
    "Strings", "OOP", "Data Structures", "Algorithms"
  ];

  const languages = [
    { value: "python", label: "Python", starter: '# Write Python here\nprint("Hello")' },
    { value: "javascript", label: "JavaScript", starter: '// Write JS here\nconsole.log("Hello")' },
    { value: "java", label: "Java", starter: 'class Main {\n public static void main(String[] args){\n  System.out.println("Hello");\n }\n}'}
  ];

  const [topic, setTopic] = useState("");
  const [level, setLevel] = useState("Beginner");

  useEffect(() => {
    const langConf = languages.find(l => l.value === language);
    setCode(langConf?.starter || "");
  }, [language]);

  const generateTasks = async () => {
    if (!topic) return alert("Select topic first!");
    setLoading(true);
    try {
      const r = await api.post("/tasks/generate", { topic, level, count: 3 });
      setTasks(r.data.tasks);
    } catch {
      setTasks([
        { id: 1, title: `${topic} Challenge`, description: `Solve a ${topic} problem.`, expected_output: "Output example" }
      ]);
    }
    setLoading(false);
  };

  const runCode = async () => {
    if (!selectedTask) return alert("Pick a task first!");
    setExecuting(true);
    try {
      const r = await api.post("/code/submit", {
        task_id: selectedTask.id,
        language,
        source_code: code,
        expected_output: selectedTask.expected_output
      });
      setTimeout(async () => {
        const res = await api.get(`/code/result/${r.data.submission_id}`);
        const s = res.data.submission;
        setOutput(s.actual_output || s.exec_stderr);
        setSubmissions(prev => [s, ...prev.slice(0, 4)]);
        setExecuting(false);
      }, 2000);
    } catch (e) {
      setOutput("Execution failed");
      setExecuting(false);
    }
  };

  const resetCode = () => {
    const lang = languages.find(l => l.value === language);
    setCode(lang.starter);
    setOutput("");
  };

  return (
    <div className="my-6 max-w-6xl mx-auto px-4">

      {/* Heading */}
      <motion.h1 initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} className="text-2xl font-semibold text-center mb-4">💻 Practice Coding</motion.h1>

      {/* Task Generator */}
  <div className="bg-white rounded shadow p-4 mb-4 border border-transparent">
        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="text-sm">Topic</label>
            <select className="w-full border rounded p-2" value={topic} onChange={e => setTopic(e.target.value)}>
              <option value="">Select..</option>
              {topics.map(t => <option key={t}>{t}</option>)}
            </select>
          </div>

          <div>
            <label className="text-sm">Level</label>
            <select className="w-full border rounded p-2" value={level} onChange={e => setLevel(e.target.value)}>
              <option>Beginner</option>
              <option>Intermediate</option>
              <option>Advanced</option>
            </select>
          </div>

            <div className="flex items-end">
            <button onClick={generateTasks} disabled={!topic || loading} className="w-full bg-primary text-white py-2 rounded">{loading ? "Generating..." : "Generate Tasks"}</button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-6">
        {/* Tasks list */}
        <div className="col-span-12 lg:col-span-3">
          <div className="space-y-2">
            {tasks.map((t,i) => (
              <div key={i} className={`p-3 rounded ${selectedTask?.id === t.id ? 'ring-2 ring-primary/40' : 'bg-white'}`} onClick={() => setSelectedTask(t)} style={{cursor:'pointer'}}>
                <div className="font-semibold">{t.title}</div>
                <div className="text-sm text-gray-500">{t.description}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Code Editor + Task */}
        <div className="col-span-12 lg:col-span-9">
          {!selectedTask && (
            <div className="text-center py-12 bg-white dark:bg-slate-800 rounded shadow">
              <CodeBracketIcon className="mx-auto mb-3" style={{width:56,height:56,color:'#adb5bd'}}/>
              <div className="text-gray-500">Select a task to begin</div>
            </div>
          )}

          {selectedTask && (
            <div className="bg-white dark:bg-slate-800 rounded shadow p-4">
              <h5>{selectedTask.title}</h5>
              <p className="text-sm text-gray-500">{selectedTask.description}</p>

              <div className="mb-3">
                {languages.map(l => (
                    <button key={l.value} className={`px-3 py-1 mr-2 mb-2 rounded ${language===l.value? 'bg-primary text-white':'bg-gray-100'}`} onClick={() => setLanguage(l.value)}>{l.label}</button>
                  ))}
              </div>

              <textarea value={code} onChange={e => setCode(e.target.value)} rows={12} className="w-full font-mono bg-black text-green-400 p-3 rounded" />

              <div className="flex justify-between mt-3">
                <button className="px-3 py-1 rounded bg-gray-100" onClick={resetCode}><ArrowPathIcon className="inline-block mr-1"/> Reset</button>
                <button className="px-3 py-1 rounded bg-primary text-white" onClick={runCode} disabled={executing}>{executing? 'Running...':'Run Code'}</button>
              </div>

              {output && (
                <div className="mt-3">
                  <div className="font-semibold mb-2"><DocumentTextIcon className="inline-block mr-1"/> Output</div>
                  <pre className="bg-black text-green-400 p-3 rounded" style={{whiteSpace:'pre-wrap'}}>{output}</pre>
                </div>
              )}
            </div>
          )}

          {/* Recent Submissions */}
          {submissions.length > 0 && (
            <div className="bg-white dark:bg-slate-800 rounded shadow p-3 mt-3">
              <div className="font-semibold mb-2">Recent Submissions</div>
              <div className="space-y-2">
                {submissions.map((s,i) => (
                  <div key={i} className="flex justify-between items-center p-2 bg-gray-50 dark:bg-slate-700 rounded">
                    <div>{s.language} — Score {s.score || 0}%</div>
                    <div className="text-sm text-gray-500 flex items-center gap-1"><ClockIcon className="w-4 h-4"/> {s.exec_time || "N/A"}ms</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
