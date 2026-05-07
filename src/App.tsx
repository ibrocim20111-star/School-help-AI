import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Send, 
  Copy, 
  Check, 
  BookOpen, 
  Sun, 
  Moon, 
  Sparkles, 
  History, 
  RotateCcw,
  GraduationCap,
  Camera,
  Image as ImageIcon,
  X,
  User,
  LogOut
} from 'lucide-react';
import Markdown from 'react-markdown';
import { cn } from './lib/utils';
import { solveSchoolQuestion } from './services/geminiService';
import { auth, db, signInWithGoogle } from './services/firebase';
import { onAuthStateChanged, signOut, User as FirebaseUser } from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc, onSnapshot } from 'firebase/firestore';

interface UserProfile {
  email: string;
  age: number;
  isHuman: boolean;
  queriesCount: number;
  imagesCount: number;
  lastResetDate: string;
}

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [onboardingAge, setOnboardingAge] = useState('');
  const [onboardingHuman, setOnboardingHuman] = useState(false);
  const [language, setLanguage] = useState<'uz' | 'en' | 'ru'>('uz');
  const [question, setQuestion] = useState('');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [isCopied, setIsCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const answerRef = useRef<HTMLDivElement>(null);

  const [isCameraActive, setIsCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Labels based on language
  const labels = {
    uz: {
      title: "Istalgan savolga javob",
      subtitle: "Matematika, Fizika, Tarix va boshqa fanlar bo'yicha yordam. Tezgina javob oling.",
      placeholder: "Vazifangizni shu yerga yozing...",
      solve: "Yechish",
      explanation: "Siz uchun javob",
      reset: "Tozalash",
      capture: "Rasmga olish",
      cancel: "Bekor qilish"
    },
    en: {
      title: "Any question, answered.",
      subtitle: "Get help with Math, Physics, History, and more. Fast and simple.",
      placeholder: "Ask your homework question here...",
      solve: "Solve",
      explanation: "Your Answer",
      reset: "Reset",
      capture: "Capture",
      cancel: "Cancel"
    },
    ru: {
      title: "Ответ на любой вопрос",
      subtitle: "Помощь по математике, физике, истории и другим предметам. Быстро и просто.",
      placeholder: "Задайте свой вопрос здесь...",
      solve: "Решить",
      explanation: "Ваш ответ",
      reset: "Сбросить",
      capture: "Сфотографировать",
      cancel: "Отмена"
    }
  }[language];

  // Initialize theme and auth
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));
        if (userDoc.exists()) {
          setProfile(userDoc.data() as UserProfile);
          // Check for reset daily
          const today = new Date().toISOString().split('T')[0];
          if (userDoc.data().lastResetDate !== today) {
            await updateDoc(doc(db, 'users', firebaseUser.uid), {
              queriesCount: 0,
              imagesCount: 0,
              lastResetDate: today
            });
          }
        } else {
          setShowOnboarding(true);
        }
      } else {
        setProfile(null);
      }
      setIsAuthLoading(false);
    });

    return () => unsubscribe();
  }, [isDarkMode]);

  // Real-time profile updates
  useEffect(() => {
    if (user) {
      const unsubscribe = onSnapshot(doc(db, 'users', user.uid), (doc) => {
        if (doc.exists()) {
          setProfile(doc.data() as UserProfile);
        }
      });
      return () => unsubscribe();
    }
  }, [user]);

  const handleOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !onboardingAge || !onboardingHuman) return;

    const newProfile: UserProfile = {
      email: user.email || '',
      age: parseInt(onboardingAge),
      isHuman: onboardingHuman,
      queriesCount: 0,
      imagesCount: 0,
      lastResetDate: new Date().toISOString().split('T')[0]
    };

    try {
      await setDoc(doc(db, 'users', user.uid), newProfile);
      setProfile(newProfile);
      setShowOnboarding(false);
    } catch (err) {
      console.error("Error creating profile:", err);
      setError("Profil yaratishda xatolik yuz berdi.");
    }
  };

  const updateUsage = async (isImage: boolean) => {
    if (!user || !profile) return;
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        queriesCount: profile.queriesCount + 1,
        imagesCount: isImage ? profile.imagesCount + 1 : profile.imagesCount
      });
    } catch (err) {
      console.error("Error updating usage:", err);
    }
  };

  const startCamera = async () => {
    setIsCameraActive(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { facingMode: 'environment' } 
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      console.error("Error accessing camera:", err);
      setError("Camera access denied or not available.");
      setIsCameraActive(false);
    }
  };

  const stopCamera = () => {
    const stream = videoRef.current?.srcObject as MediaStream;
    stream?.getTracks().forEach(track => track.stop());
    setIsCameraActive(false);
  };

  const capturePhoto = () => {
    if (videoRef.current && canvasRef.current) {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext('2d');
      if (context) {
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg');
        setSelectedImage(dataUrl);
        setImagePreview(dataUrl);
        stopCamera();
      }
    }
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64String = reader.result as string;
        setSelectedImage(base64String);
        setImagePreview(base64String);
      };
      reader.readAsDataURL(file);
    }
  };

  const removeImage = () => {
    setSelectedImage(null);
    setImagePreview(null);
  };

  const handleSolve = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!question.trim() && !selectedImage || isLoading) return;

    setIsLoading(true);
    setError(null);
    setAnswer(null);

    try {
      const result = await solveSchoolQuestion(question, language, selectedImage || undefined);
      setAnswer(result || 'Sorry, I couldn\'t generate an answer.');
      await updateUsage(!!selectedImage);
      setQuestion(''); 
      setSelectedImage(null);
      setImagePreview(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An unexpected error occurred');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = () => {
    if (!answer) return;
    navigator.clipboard.writeText(answer);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  const handleReset = () => {
    setQuestion('');
    setAnswer(null);
    setError(null);
  };

  return (
    <div className={cn(
      "min-h-screen transition-colors duration-300 font-sans",
      isDarkMode ? "bg-neutral-950 text-neutral-100" : "bg-neutral-50 text-neutral-900"
    )}>
      {/* Header */}
      <header className="fixed top-0 w-full z-50 border-b border-neutral-200/10 backdrop-blur-md bg-white/5 flex justify-between items-center px-6 py-4">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-xl bg-red-600/20 text-red-600">
            <GraduationCap size={24} />
          </div>
          <h1 className="text-xl font-bold tracking-tight">School Help AI</h1>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex bg-neutral-500/10 p-1 rounded-xl">
            {(['uz', 'en', 'ru'] as const).map((lang) => (
              <button
                key={lang}
                onClick={() => setLanguage(lang)}
                className={cn(
                  "px-3 py-1 rounded-lg text-xs font-bold uppercase transition-all",
                  language === lang 
                    ? "bg-red-600 text-white shadow-sm" 
                    : "text-neutral-500 hover:text-neutral-300"
                )}
              >
                {lang}
              </button>
            ))}
          </div>
          <button 
            onClick={() => setIsDarkMode(!isDarkMode)}
            className="p-2 rounded-full hover:bg-neutral-500/10 transition-colors"
            id="theme-toggle"
          >
            {isDarkMode ? <Sun size={20} /> : <Moon size={20} />}
          </button>
          {user && (
            <button 
              onClick={() => signOut(auth)}
              className="p-2 rounded-full hover:bg-red-500/10 text-neutral-500 hover:text-red-500 transition-colors"
              title="Log out"
            >
              <LogOut size={20} />
            </button>
          )}
        </div>
      </header>

      {isAuthLoading ? (
        <div className="min-h-screen flex items-center justify-center">
          <div className="w-8 h-8 border-4 border-red-600/20 border-t-red-600 rounded-full animate-spin" />
        </div>
      ) : !user ? (
        <main className="min-h-screen flex flex-col items-center justify-center px-6 relative overflow-hidden">
          {/* Background Decorations */}
          <div className="absolute inset-0 z-0 pointer-events-none opacity-20">
            <div className="absolute top-1/4 left-1/4 w-32 h-32 text-red-500 rotate-12">
              <svg viewBox="0 0 100 100" fill="currentColor">
                <polygon points="50,5 95,38 78,92 22,92 5,38" />
              </svg>
            </div>
            <div className="absolute bottom-1/4 right-1/4 w-40 h-40 text-red-600 -rotate-12">
              <svg viewBox="0 0 100 100" fill="currentColor">
                <polygon points="50,5 95,38 78,92 22,92 5,38" />
              </svg>
            </div>
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full h-full">
              <svg className="w-full h-full text-red-500/20" viewBox="0 0 1000 1000">
                <path d="M0,500 C250,400 250,600 500,500 C750,400 750,600 1000,500" fill="none" stroke="currentColor" strokeWidth="2" className="animate-pulse" />
                <path d="M0,600 C250,500 250,700 500,600 C750,500 750,700 1000,600" fill="none" stroke="currentColor" strokeWidth="1" className="animate-pulse delay-75" />
              </svg>
            </div>
          </div>
          
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center max-w-md w-full space-y-8 relative z-10"
          >
            <div className="flex justify-center">
              <div className="p-5 rounded-3xl bg-red-600/10 text-red-500">
                <GraduationCap size={64} />
              </div>
            </div>
            <div className="space-y-2">
              <h1 className="text-4xl font-bold tracking-tight">School Help AI</h1>
              <p className="text-neutral-500">O'quvchilar uchun eng qulay AI yordamchi. Kirish uchun Google hisobingizdan foydalaning.</p>
            </div>
            <button 
              onClick={() => signInWithGoogle()}
              className="w-full py-4 rounded-2xl bg-white text-neutral-900 border border-neutral-200 font-bold flex items-center justify-center gap-3 hover:bg-neutral-50 transition-all shadow-sm active:scale-[0.98]"
            >
              <img src="https://www.google.com/favicon.ico" className="w-5 h-5" alt="Google" />
              Google orqali kirish
            </button>
          </motion.div>
        </main>
      ) : (
        <main className="max-w-3xl mx-auto pt-32 pb-24 px-6 relative">
          {/* Main Content Background Decorations */}
          <div className="fixed inset-0 z-0 pointer-events-none opacity-5">
            {[...Array(8)].map((_, i) => (
              <div 
                key={i}
                className="absolute text-red-600"
                style={{ 
                  top: `${Math.random() * 100}%`, 
                  left: `${Math.random() * 100}%`,
                  width: `${Math.random() * 64 + 32}px`,
                  transform: `rotate(${Math.random() * 360}deg)`
                }}
              >
                <svg viewBox="0 0 100 100" fill="currentColor">
                  <polygon points="50,5 95,38 78,92 22,92 5,38" />
                </svg>
              </div>
            ))}
            <div className="absolute inset-0 opacity-20">
              <svg className="w-full h-full text-red-600" viewBox="0 0 1000 1000" preserveAspectRatio="none">
                <path d="M0,200 C250,100 250,300 500,200 C750,100 750,300 1000,200" fill="none" stroke="currentColor" strokeWidth="2" className="animate-pulse" />
                <path d="M0,800 C250,700 250,900 500,800 C750,700 750,900 1000,800" fill="none" stroke="currentColor" strokeWidth="2" className="animate-pulse delay-500" />
                <path d="M0,500 C200,450 400,550 600,500 C800,450 1000,550 1000,500" fill="none" stroke="currentColor" strokeWidth="1" className="animate-pulse delay-200" />
              </svg>
            </div>
          </div>

        <div className="flex flex-col items-center mb-12 relative z-10">
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center whitespace-normal"
          >
            <h2 className="text-4xl md:text-5xl font-extrabold mb-4 pb-2 leading-tight bg-gradient-to-r from-red-400 via-red-600 to-red-800 bg-clip-text text-transparent">
              {labels.title}
            </h2>
            <p className="text-neutral-500 max-w-sm mx-auto">
              {labels.subtitle}
            </p>
          </motion.div>
        </div>

        {/* Input Area */}
        <section className="mb-8" id="input-section">
          <form onSubmit={handleSolve} className="relative space-y-4">
            <div className="relative">
              <textarea
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder={labels.placeholder}
                className={cn(
                  "w-full p-6 pr-16 rounded-3xl border-2 transition-all duration-200 resize-none outline-none text-lg",
                  isDarkMode 
                    ? "bg-neutral-900 border-neutral-800 focus:border-red-500/50 text-white" 
                    : "bg-white border-neutral-200 focus:border-red-600 text-neutral-900 shadow-sm"
                )}
                rows={4}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSolve();
                  }
                }}
                id="question-input"
              />
              
              <div className="absolute bottom-4 left-6 flex items-center gap-2">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageChange}
                  className="hidden"
                  id="image-upload"
                />
                <label
                  htmlFor="image-upload"
                  className="p-2 rounded-xl bg-neutral-500/10 text-neutral-500 hover:text-red-600 hover:bg-red-600/10 cursor-pointer transition-all active:scale-95"
                  title="Upload image"
                >
                  <ImageIcon size={20} />
                </label>

                <button
                  type="button"
                  onClick={startCamera}
                  className="p-2 rounded-xl bg-neutral-500/10 text-neutral-500 hover:text-red-600 hover:bg-red-600/10 cursor-pointer transition-all active:scale-95"
                  title="Take photo"
                >
                  <Camera size={20} />
                </button>
              </div>

              <button
                type="submit"
                disabled={isLoading || (!question.trim() && !selectedImage)}
                className={cn(
                  "absolute bottom-4 right-4 p-3 rounded-2xl transition-all duration-200",
                  isLoading || (!question.trim() && !selectedImage)
                    ? "bg-neutral-700 text-neutral-500 cursor-not-allowed" 
                    : "bg-red-600 hover:bg-red-700 text-white shadow-lg shadow-red-500/20 active:scale-95"
                )}
                id="solve-button"
              >
                {isLoading ? (
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <Send size={20} />
                )}
              </button>
            </div>

            {/* Camera Modal */}
            <AnimatePresence>
              {isCameraActive && (
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="fixed inset-0 z-[100] bg-black flex flex-col items-center justify-center p-4"
                >
                  <div className="relative w-full max-w-2xl aspect-[3/4] bg-neutral-900 rounded-3xl overflow-hidden shadow-2xl">
                    <video 
                      ref={videoRef} 
                      autoPlay 
                      playsInline 
                      className="w-full h-full object-cover"
                    />
                    <canvas ref={canvasRef} className="hidden" />
                    
                    <div className="absolute bottom-10 w-full flex justify-center items-center gap-8">
                      <button 
                        type="button"
                        onClick={stopCamera}
                        className="p-4 rounded-full bg-white/10 text-white hover:bg-white/20 backdrop-blur-md transition-all"
                      >
                        <X size={24} />
                      </button>
                      <button 
                        type="button"
                        onClick={capturePhoto}
                        className="w-20 h-20 rounded-full border-4 border-white flex items-center justify-center hover:scale-105 active:scale-95 transition-all"
                      >
                        <div className="w-16 h-16 bg-white rounded-full" />
                      </button>
                      <div className="w-12 h-12" /> {/* Spacer */}
                    </div>
                  </div>
                  <p className="mt-6 text-white text-sm font-medium tracking-wide animate-pulse">
                    {labels.capture}
                  </p>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Image Preview */}
            <AnimatePresence>
              {imagePreview && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  className="relative inline-block"
                >
                  <div className="relative w-32 h-32 rounded-2xl overflow-hidden border-2 border-red-500 group">
                    <img
                      src={imagePreview}
                      alt="Preview"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={removeImage}
                      className="absolute top-1 right-1 bg-neutral-900/80 text-white p-1 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </form>
          <div className="mt-3 flex gap-3 flex-wrap justify-center sm:justify-start">
            {(language === 'uz' 
              ? ['Pifagor teoremasi', 'Rim tarixi', 'Fotosintez nima?'] 
              : language === 'ru'
              ? ['Теорема Пифагора', 'История Рима', 'Что такое фотосинтез?']
              : ['Explain Pythagoras', 'History of Rome', 'What is Photosynthesis?']
            ).map((hint) => (
              <button
                key={hint}
                onClick={() => setQuestion(hint)}
                className="text-xs px-3 py-1.5 rounded-full border border-neutral-500/20 hover:border-neutral-500/50 transition-colors text-neutral-500"
              >
                {hint}
              </button>
            ))}
          </div>
        </section>

        {/* Answer Area */}
        <AnimatePresence mode="wait">
          {(answer || isLoading || error) && (
            <motion.div
              key="answer-display"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative"
            >
              <div className={cn(
                "p-8 rounded-3xl border",
                isDarkMode 
                  ? "bg-neutral-900/50 border-neutral-800 text-neutral-200" 
                  : "bg-white border-neutral-200 text-neutral-800 shadow-md"
              )}>
                <div className="flex justify-between items-center mb-6">
                  <div className="flex items-center gap-2 text-red-600 font-medium">
                    <Sparkles size={18} />
                    <span>{labels.explanation}</span>
                  </div>
                  <div className="flex gap-2">
                    {answer && (
                      <button
                        onClick={handleCopy}
                        className="p-2 rounded-lg hover:bg-neutral-500/10 text-neutral-500 transition-all active:scale-90"
                        title="Copy answer"
                        id="copy-button"
                      >
                        {isCopied ? <Check size={18} className="text-green-500" /> : <Copy size={18} />}
                      </button>
                    )}
                    <button
                      onClick={handleReset}
                      className="p-2 rounded-lg hover:bg-neutral-500/10 text-neutral-500 transition-all active:scale-90"
                      title={labels.reset}
                      id="reset-button"
                    >
                      <RotateCcw size={18} />
                    </button>
                  </div>
                </div>

                <div className="prose prose-neutral dark:prose-invert max-w-none" ref={answerRef}>
                  {isLoading ? (
                    <div className="space-y-4">
                      <div className="h-4 bg-neutral-500/10 rounded w-3/4 animate-pulse" />
                      <div className="h-4 bg-neutral-500/10 rounded w-full animate-pulse" />
                      <div className="h-4 bg-neutral-500/10 rounded w-5/6 animate-pulse" />
                    </div>
                  ) : error ? (
                    <div className="text-red-500 flex items-center gap-2">
                      <BookOpen size={18} />
                      <p>{error}</p>
                    </div>
                  ) : (
                    <div className="markdown-body">
                      <Markdown>{answer}</Markdown>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Onboarding Overlay */}
        <AnimatePresence>
          {showOnboarding && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[101] bg-neutral-950/80 backdrop-blur-sm flex items-center justify-center p-6"
            >
              <motion.div 
                initial={{ scale: 0.9, y: 20 }}
                animate={{ scale: 1, y: 0 }}
                className={cn(
                  "w-full max-w-md p-8 rounded-3xl border shadow-2xl",
                  isDarkMode ? "bg-neutral-900 border-neutral-800" : "bg-white border-neutral-200"
                )}
              >
                <h3 className="text-2xl font-bold mb-6">Xush kelibsiz! 👋</h3>
                <form onSubmit={handleOnboarding} className="space-y-6">
                  <div>
                    <label className="block text-sm font-medium text-neutral-500 mb-2">Yoshingizni kiriting</label>
                    <input 
                      type="number" 
                      required
                      min="5" 
                      max="99"
                      value={onboardingAge}
                      onChange={(e) => setOnboardingAge(e.target.value)}
                      className="w-full p-4 rounded-2xl bg-neutral-500/5 border border-neutral-500/10 outline-none focus:border-red-500/50"
                      placeholder="Masalan: 15"
                    />
                  </div>
                  <div className="flex items-center gap-3 p-4 rounded-2xl bg-neutral-500/5 border border-neutral-500/10">
                    <input 
                      type="checkbox" 
                      id="human-verify"
                      checked={onboardingHuman}
                      onChange={(e) => setOnboardingHuman(e.target.checked)}
                      className="w-5 h-5 accent-red-600"
                    />
                    <label htmlFor="human-verify" className="text-sm font-medium">Men haqiqiy insonman</label>
                  </div>
                  <button 
                    type="submit"
                    disabled={!onboardingAge || !onboardingHuman}
                    className="w-full py-4 rounded-2xl bg-red-600 text-white font-bold hover:bg-red-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Davom etish
                  </button>
                </form>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
      )}

      {/* Footer */}
      <footer className={cn(
        "fixed bottom-0 w-full py-4 text-center text-xs tracking-widest uppercase opacity-50",
        isDarkMode ? "bg-neutral-950/80" : "bg-neutral-50/80"
      )}>
        School Help AI • Built to Help You Learn
      </footer>
    </div>
  );
}

