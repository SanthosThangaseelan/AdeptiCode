import React, { useState, useEffect } from "react";
import { useAuth } from "../contexts/AuthContext";
import { motion } from "framer-motion";
import {
  QuestionMarkCircleIcon,
  ClockIcon,
  LightBulbIcon,
  TrophyIcon
} from "@heroicons/react/24/outline";
import api from "../services/api";
import LoadingSpinner from "../components/LoadingSpinner";
import toast, { Toaster } from "react-hot-toast";

export default function Quiz() {
  const { user } = useAuth();

  const topics = [
    "HTML Basics", "CSS Fundamentals", "JavaScript Basics", "React Fundamentals",
    "Node.js Basics", "Database Design", "Python Syntax", "Data Structures"
  ];

  const difficulties = ["Beginner", "Intermediate", "Advanced"];

  const [selectedTopic, setSelectedTopic] = useState("");
  const [difficulty, setDifficulty] = useState("Beginner");
  const [quiz, setQuiz] = useState(null);
  const [count, setCount] = useState(10);
  const [loadingMsg, setLoadingMsg] = useState("");
  const [loading, setLoading] = useState(false);

  const [current, setCurrent] = useState(0);
  const [answers, setAnswers] = useState({});
  const [showHint, setShowHint] = useState(false);
  const [quizCompleted, setQuizCompleted] = useState(false);

  const [timeLeft, setTimeLeft] = useState(300);
  const [results, setResults] = useState(null);

  // Timer Logic
  useEffect(() => {
    if (!quiz || quizCompleted) return;
    if (timeLeft <= 0) return finishQuiz();

    const t = setTimeout(() => setTimeLeft(t => t - 1), 1000);
    return () => clearTimeout(t);
  }, [timeLeft, quiz, quizCompleted]);

  // ==============================
  // 🎯 Generate Quiz
  // ==============================
  const generateQuiz = async () => {
    if (!selectedTopic) return alert("Select a topic first!");

    setLoading(true);
    setLoadingMsg("AI preparing your quiz...");

    const msgs = [
      "Analyzing syllabus...",
      "Picking optimal difficulty...",
      "Generating smart questions...",
      "Finalizing quiz..."
    ];
    let idx = 0;
    const interval = setInterval(() => {
      setLoadingMsg(msgs[idx]);
      idx = (idx + 1) % msgs.length;
    }, 1500);

    try {
      // Call ML service for quiz generation (POST)
      const payload = { topic: selectedTopic, difficulty, count };
      const res = await api.post("http://localhost:8000/v1/generate/quiz", payload);

      clearInterval(interval);
      setLoading(false);

      // Accept responses of shape { quiz: { ... } } or { questions: [...] }
      if (res.data?.quiz) {
        setQuiz(res.data.quiz);
      } else if (res.data?.questions) {
        setQuiz({ topic: selectedTopic, questions: res.data.questions });
      } else if (res.data) {
        // fallback: assume response is the quiz object
        setQuiz(res.data);
      }

      setCurrent(0);
      setAnswers({});
      setShowHint(false);
      setTimeLeft(300);
      toast.success("Quiz ready — good luck!");
    } catch (err) {
      clearInterval(interval);
      setLoading(false);
      console.error(err);
      toast.error("Quiz generation failed — try again");
    }
  };

  // ==============================
  // ✅ Submit Quiz
  // ==============================
  const finishQuiz = () => {
    setQuizCompleted(true);

    let correct = 0;
    quiz.questions.forEach((q, i) => {
      if (answers[i] === q.answer) correct++;
    });

    setResults({
      score: Math.round((correct / quiz.questions.length) * 100),
      correct,
      total: quiz.questions.length,
      timeUsed: 300 - timeLeft
    });
  };

  const formatTime = s =>
    `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

  // ================================================================
  // 📌 SCREEN 1 — QUIZ SETUP UI
  // ================================================================
  if (!quiz && !quizCompleted) {
    return (
      <div className="my-6 max-w-xl mx-auto px-4">
        <Toaster />
        <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} className="text-center mb-4">
          <h1 className="text-2xl font-semibold text-primary">🧠 AI Quiz Generator</h1>
          <p className="text-sm text-primary opacity-70">Select your topic & difficulty</p>
        </motion.div>

        <div className="bg-white rounded-lg shadow-sm p-3 border border-primary/10">
          <label className="block text-sm font-medium text-primary mb-1">Topic</label>
          <select className="w-full border rounded p-1 mb-3 text-sm border-primary/10" value={selectedTopic} onChange={e => setSelectedTopic(e.target.value)}>
            <option value="">Select topic...</option>
            {topics.map(t => <option key={t}>{t}</option>)}
          </select>

          <div className="flex gap-3 items-center mb-3">
            <div className="flex-1">
              <div className="mb-1 text-sm text-primary opacity-80">Difficulty</div>
              <div className="flex flex-wrap gap-2">
                {difficulties.map(l => (
                  <button key={l} className={`px-2 py-0.5 rounded text-sm ${difficulty === l ? 'bg-primary text-white' : 'bg-primary/10 text-primary'}`} onClick={() => setDifficulty(l)}>{l}</button>
                ))}
              </div>
            </div>

            <div style={{width:110}}>
              <div className="mb-1 text-sm text-primary opacity-80">Questions</div>
              <select className="w-full border rounded p-1 text-sm border-primary/10" value={count} onChange={e => setCount(Number(e.target.value))}>
                {[2,5,10,15].map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </div>
          </div>

          <div className="mb-3 text-sm text-primary opacity-70">• AI generated • Timer per quiz • Hints available</div>

          {loading ? (
            <div className="flex items-center gap-3 py-2">
              <LoadingSpinner />
              <div className="text-primary">{loadingMsg}</div>
            </div>
          ) : (
            <div className="flex justify-end">
              <button onClick={generateQuiz} disabled={!selectedTopic} className="inline-flex items-center gap-2 bg-primary text-white px-3 py-1 rounded text-sm" title="Start quiz"> <QuestionMarkCircleIcon className="inline-block" style={{width:18,height:18}} /> Start</button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ================================================================
  // 🎉 SCREEN 2 — RESULTS
  // ================================================================
  if (quizCompleted && results) {
    return (
      <div className="my-6 max-w-3xl mx-auto px-4 text-center">
        <Toaster />
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
          <TrophyIcon className="mx-auto mb-3" style={{width:64,height:64,color:'#f59e0b'}} />
          <h2 className="text-xl font-semibold">Quiz Finished!</h2>
          <p className="text-primary opacity-80">{results.score}% Score — {results.correct}/{results.total} correct</p>
        </motion.div>

        <div className="bg-white rounded shadow my-4 p-4 border border-primary/10">
          <p className="mb-0">Time Used: {formatTime(results.timeUsed)}</p>
        </div>

        <div className="flex gap-3 justify-center">
          <button onClick={() => window.location.reload()} className="bg-primary text-white px-4 py-2 rounded">New Quiz</button>
          <button onClick={() => (window.location.href = "/practice")} className="bg-primary/10 text-primary px-4 py-2 rounded">Practice More</button>
        </div>
      </div>
    );
  }

  // ================================================================
  // 🧪 SCREEN 3 — QUIZ ACTIVE UI
  // ================================================================
  const q = quiz.questions[current];

  return (
    <div className="my-6 max-w-3xl mx-auto px-4">
      <Toaster />

      <div className="flex justify-between items-center mb-3">
        <div className="font-semibold">{quiz.topic} — {difficulty}</div>
        <div className={`font-mono font-bold ${timeLeft < 60 ? 'text-red-500' : 'text-primary'}`}><ClockIcon className="inline-block mr-1"/> {formatTime(timeLeft)}</div>
      </div>

      <div className="w-full bg-primary/10 h-2 rounded mb-4 overflow-hidden">
        <div className="h-2 bg-primary" style={{width: `${((current+1)/quiz.questions.length)*100}%`}} />
      </div>

      <motion.div key={current} initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40 }}>
        <div className="bg-white rounded shadow p-5 border border-primary/10">
          <h5 className="mb-3">{q.question}</h5>

          <div className="grid gap-3 mb-3">
            {q.options.map((opt, idx) => {
              const selected = answers[current] === idx;
              return (
                <button key={idx} className={`text-left p-3 rounded ${selected? 'ring-2 ring-primary bg-primary/10 text-primary':'bg-white'}`} onClick={() => setAnswers({ ...answers, [current]: idx })}>
                  {opt}
                </button>
              );
            })}
          </div>

          {q.explanation && (
            <div className="mb-3">
              {!showHint ? (
                <button onClick={() => setShowHint(true)} className="text-indigo-600 text-sm p-0 inline-flex items-center"> <LightBulbIcon className="inline-block mr-1"/> Show Hint</button>
              ) : (
                <div className="p-2 bg-yellow-100 border rounded">💡 {q.explanation}</div>
              )}
            </div>
          )}

          <div className="flex justify-between">
            <button disabled={current === 0} onClick={() => { setCurrent(current - 1); setShowHint(false); }} className="px-3 py-1 rounded bg-primary/10 text-primary disabled:opacity-50">Prev</button>

            {current === quiz.questions.length - 1 ? (
              <button onClick={() => { finishQuiz(); toast.success('Quiz submitted'); }} className="px-3 py-1 rounded bg-primary text-white">Finish</button>
            ) : (
              <button onClick={() => { setCurrent(current + 1); setShowHint(false); }} className="px-3 py-1 rounded bg-primary text-white">Next</button>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
