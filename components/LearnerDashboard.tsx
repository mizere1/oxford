import React, { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import Header from './Header';
import { Hourglass, CheckCircle, DollarSign, AlertTriangle, BookOpenCheck, Trash2, Award } from 'lucide-react';
import type { Curriculum, Unit, LearningModuleContent, ExamAttempt, Semester, UnitProgress } from '../types';
// FIX: Import GenerateContentResponse to correctly type the API response.
import { GoogleGenAI, Type, GenerateContentResponse } from "@google/genai";
import { doc, setDoc, updateDoc, increment } from 'firebase/firestore';
import { db } from '../services/firebase';
import Spinner from './Spinner';

import CurriculumSetup from './CurriculumSetup';
import CurriculumViewer from './CurriculumViewer';
import LearningModule from './LearningModule';
import ExamModal from './ExamModal';
import GradesViewer from './GradesViewer';

// Helper function for retrying promises with exponential backoff
const withRetry = async <T,>(
  fn: () => Promise<T>,
  retries = 5, // Increased retries to be more forceful.
  delay = 1000
): Promise<T> => {
  let lastError: unknown;
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (e) {
      lastError = e;
      console.error(`Attempt ${i + 1} failed:`, e);
      if (i < retries - 1) {
        const backoff = delay * Math.pow(2, i);
        console.log(`Retrying in ${backoff}ms...`);
        await new Promise((res) => setTimeout(res, backoff));
      }
    }
  }
  throw lastError;
};


const LearnerDashboard: React.FC = () => {
  const { user, userData, refetchUserData } = useAuth();
  const [curriculum, setCurriculum] = useState<Curriculum | null>(null);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  const [activeUnit, setActiveUnit] = useState<Unit | null>(null);
  const [moduleContent, setModuleContent] = useState<LearningModuleContent | null>(null);
  const [isGeneratingModule, setIsGeneratingModule] = useState<boolean>(false);
  const [moduleError, setModuleError] = useState<string>('');
  
  const [selectedExam, setSelectedExam] = useState<ExamAttempt | null>(null);
  const [activeView, setActiveView] = useState<'plan' | 'grades'>('plan');

  // Removed useEffect that loaded curriculum from localStorage to ensure data is always fresh and not stored offline.

  const handleGenerateCurriculum = async (programLevel: string, fieldOfStudy: string, pacingMode: string) => {
    setIsGenerating(true);
    setError('');

    const schema = {
      type: Type.OBJECT, properties: { programLevel: { type: Type.STRING }, fieldOfStudy: { type: Type.STRING }, semesters: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { semester: { type: Type.INTEGER }, title: { type: Type.STRING }, units: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { unit: { type: Type.INTEGER }, title: { type: Type.STRING }, description: { type: Type.STRING }, projects: { type: Type.ARRAY, items: { type: Type.STRING } }, timeline: { type: Type.STRING } }, required: ['unit', 'title', 'description', 'projects', 'timeline'] } } }, required: ['semester', 'title', 'units'] } } }, required: ['programLevel', 'fieldOfStudy', 'semesters']
    };

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const prompt = `Create a comprehensive curriculum for a ${programLevel} program in ${fieldOfStudy}. The pacing is ${pacingMode}. Return a complete JSON object based on the provided schema. The curriculum should be broken down into semesters, and each semester into learning units. For each unit, provide a title, a detailed description, suggested projects, and an estimated timeline.`;
      
      const generate = () => ai.models.generateContent({
        model: 'gemini-2.5-pro', contents: prompt, config: { responseMimeType: "application/json", responseSchema: schema },
      });

      // FIX: Explicitly type the response to help TypeScript infer the correct type from the generic withRetry helper.
      const response: GenerateContentResponse = await withRetry(generate);

      const curriculumJson = response.text.trim();
      // Sometimes the API returns the JSON wrapped in markdown, so we clean it.
      const cleanedJson = curriculumJson.replace(/^```json\s*|```$/g, '').trim();
      const newCurriculum = JSON.parse(cleanedJson) as Curriculum;
      
      // Removed saving to localStorage to drop offline data dependency.
      setCurriculum(newCurriculum);

    } catch (e) {
      console.error("AI curriculum generation failed after multiple retries:", e);
      // Removed fallback curriculum generation to enforce AI-only path.
      setError("The AI failed to generate your curriculum after multiple attempts. Please check your connection and try different study options.");
      setCurriculum(null);
    }

    setIsGenerating(false);
  };
  
  const handleStartLearning = async (unit: Unit) => {
      const unitSemester = curriculum?.semesters.find(s => s.units.some(u => u.unit === unit.unit));
      if (!curriculum || !unitSemester || !user || !userData) return;

      const unitId = `s${unitSemester.semester}-u${unit.unit}`;
      const progress = userData.unitProgress?.[unitId];

      if (progress?.status === 'approved') {
          try {
              const unitRef = doc(db, 'users', user.uid, 'units', unitId);
              await updateDoc(unitRef, { status: 'in_progress' });
              await refetchUserData();
          } catch (e) {
              console.error("Failed to update unit status to in_progress", e);
          }
      }
      
      setActiveUnit(unit);
      setIsGeneratingModule(true);
      setModuleError('');
      setModuleContent(null);

      const schema: any = {
          type: Type.OBJECT,
          properties: {
              learningObjectives: { type: Type.ARRAY, items: { type: Type.STRING } },
              youtubeVideos: {
                  type: Type.ARRAY,
                  items: {
                      type: Type.OBJECT,
                      properties: {
                          id: { type: Type.STRING, description: "A valid YouTube video ID." },
                          title: { type: Type.STRING, description: "The title of the YouTube video." }
                      },
                      required: ['id', 'title']
                  }
              },
              readingTopics: { type: Type.ARRAY, items: { type: Type.STRING } },
              projectSuggestion: { type: Type.STRING },
          },
          required: ['learningObjectives', 'youtubeVideos', 'readingTopics', 'projectSuggestion']
      };

      try {
          const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
          const prompt = `Create a learning guide for a ${curriculum.programLevel} student studying "${unit.title}" in the field of ${curriculum.fieldOfStudy}. Your role is to guide them to external resources, not to write the lesson content itself. Return a JSON object containing: learningObjectives (a list of key takeaways), youtubeVideos (a list of 3-4 objects, each with a valid 'id' and 'title' for a relevant, embeddable, educational YouTube video), readingTopics (a list of 3-4 specific Wikipedia article titles), and projectSuggestion (a single, practical project idea to apply the knowledge).`;
          
          const generate = () => ai.models.generateContent({
              model: 'gemini-2.5-flash',
              contents: prompt,
              config: { responseMimeType: "application/json", responseSchema: schema },
          });

          // FIX: Explicitly type the response to help TypeScript infer the correct type from the generic withRetry helper.
          const response: GenerateContentResponse = await withRetry(generate);

          const moduleJson = response.text.trim();
           // Sometimes the API returns the JSON wrapped in markdown, so we clean it.
          const cleanedJson = moduleJson.replace(/^```json\s*|```$/g, '').trim();
          const newModuleContent = JSON.parse(cleanedJson) as LearningModuleContent;
          setModuleContent(newModuleContent);
      } catch (e) {
          console.error("AI module generation failed after multiple retries:", e);
          setModuleError("Failed to generate AI learning guidance, even after several attempts. Please go back and try generating the module again.");
      }

      setIsGeneratingModule(false);
  };

  const handleBackToCurriculum = () => {
      setActiveUnit(null);
      setModuleContent(null);
      setModuleError('');
  };

  const handleResetCurriculum = () => {
    // Removed localStorage logic.
    setCurriculum(null);
    setError('');
    handleBackToCurriculum();
  };
  
  const handleTakeExam = (exam: ExamAttempt) => {
    setSelectedExam(exam);
  };

  const handleCloseExamModal = () => {
    setSelectedExam(null);
  };

  const handleConfirmPayment = async (exam: ExamAttempt) => {
    if (!user || !userData) return;
    try {
      const examRef = doc(db, 'users', user.uid, 'exams', exam.id);
      await setDoc(examRef, { ...exam, status: 'pending_approval' }, { merge: true });
      
      const approvalRef = doc(db, 'examApprovals', exam.id);
      await setDoc(approvalRef, {
          ...exam,
          status: 'pending_approval',
          userId: user.uid,
          userEmail: userData.email,
      });

      const userRef = doc(db, 'users', user.uid);
      await updateDoc(userRef, {
        feeBalance: increment(exam.cost)
      });
      
      alert('Payment confirmed. Your request has been sent to the administrator for approval.');
      await refetchUserData();
    } catch(e) {
        console.error("Payment confirmation failed", e);
        alert("There was an error processing your payment. Please try again.");
    }
    
    handleCloseExamModal();
  };
  
  const handleRequestUnitApproval = async (semester: Semester, unit: Unit) => {
    if (!user || !userData) return;
    const unitId = `s${semester.semester}-u${unit.unit}`;
    try {
        const newUnitProgress: UnitProgress = {
            id: unitId,
            semester: semester.semester,
            unit: unit.unit,
            title: unit.title,
            status: 'pending_approval'
        };
        
        const unitRef = doc(db, 'users', user.uid, 'units', unitId);
        await setDoc(unitRef, newUnitProgress, { merge: true });
        
        const approvalRef = doc(db, 'unitApprovals', unitId);
        await setDoc(approvalRef, {
            ...newUnitProgress,
            userId: user.uid,
            userEmail: userData.email,
        });

        alert('Your request to start the unit has been sent to the administrator.');
        await refetchUserData();
    } catch (e) {
        console.error("Unit request failed", e);
        alert("There was an error sending your request. Please try again.");
    }
  };

  const handleMarkUnitAsComplete = async (semester: Semester, unit: Unit) => {
      if (!user) return;
      const unitId = `s${semester.semester}-u${unit.unit}`;
      try {
          const unitRef = doc(db, 'users', user.uid, 'units', unitId);
          await updateDoc(unitRef, { status: 'completed' });
          await refetchUserData();
      } catch (e) {
          console.error("Failed to mark unit as complete", e);
          alert("There was an error updating the unit. Please try again.");
      }
  };

  const activeSemester = curriculum && activeUnit ? curriculum.semesters.find(s => 
    s.units.some(u => u.unit === activeUnit.unit && u.title === activeUnit.title)
  ) : null;

  return (
    <div className="min-h-screen bg-gray-100">
      <Header />
      <main className="container mx-auto p-4 sm:p-6 lg:p-8">
        <h2 className="text-3xl font-bold text-oxford-blue mb-6">Learner Dashboard</h2>
        
        {userData?.approved ? (
          <>
            {/* FIX: Cast Object.values to ExamAttempt[] to resolve type inference issue. */}
             {(Object.values(userData.exams || {}) as ExamAttempt[]).some(e => e.status === 'ready_to_take') && (
                <div className="bg-yellow-100 border-l-4 border-yellow-500 text-yellow-700 p-4 mb-6 rounded-r-lg shadow" role="alert">
                    <p className="font-bold">Exam Reminder</p>
                    <p>You have an exam that is approved and ready to be scheduled. Go to the relevant unit to get the contact details.</p>
                </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white p-6 rounded-xl shadow-lg">
                <h3 className="text-xl font-semibold text-gray-800 mb-4 flex items-center">
                  <AlertTriangle className="h-6 w-6 mr-3 text-oxford-gold" />
                  Account Status
                </h3>
                <div className="flex items-center text-green-600">
                  <CheckCircle className="h-8 w-8 mr-3" />
                  <div>
                    <p className="font-bold text-lg">Approved</p>
                    <p className="text-sm text-gray-500">Your account is active. You have full access.</p>
                  </div>
                </div>
              </div>

              <div className="bg-white p-6 rounded-xl shadow-lg">
                <h3 className="text-xl font-semibold text-gray-800 mb-4 flex items-center">
                  <DollarSign className="h-6 w-6 mr-3 text-oxford-gold" />
                  Fee Balance
                </h3>
                <div>
                  <p className="text-4xl font-bold text-oxford-blue">${userData?.feeBalance.toFixed(2)}</p>
                  <p className="text-sm text-gray-500 mt-1">This is your current outstanding balance.</p>
                </div>
              </div>
            </div>

            <div className="mt-8">
              <div className="flex flex-col sm:flex-row justify-between items-center mb-4">
                  <div className="border-b border-gray-200 w-full sm:w-auto">
                      <nav className="-mb-px flex space-x-8" aria-label="Tabs">
                          <button
                              onClick={() => setActiveView('plan')}
                              className={`${activeView === 'plan' ? 'border-oxford-blue text-oxford-blue' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'} whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm flex items-center`}
                          >
                              <BookOpenCheck className="h-5 w-5 mr-2" />
                              My Smart Learning Plan
                          </button>
                          <button
                              onClick={() => setActiveView('grades')}
                              className={`${activeView === 'grades' ? 'border-oxford-blue text-oxford-blue' : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'} whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm flex items-center`}
                          >
                              <Award className="h-5 w-5 mr-2" />
                              View My Grades
                          </button>
                      </nav>
                  </div>
                  {curriculum && !isGenerating && !activeUnit && activeView === 'plan' && (
                      <button
                        onClick={handleResetCurriculum}
                        className="flex items-center bg-red-600 text-white hover:bg-red-700 transition-colors duration-300 font-semibold py-2 px-4 rounded-lg shadow text-sm mt-4 sm:mt-0"
                        aria-label="Reset learning plan"
                      >
                        <Trash2 className="h-4 w-4 mr-2" />
                        Start a New Plan
                      </button>
                  )}
              </div>
                 <div className="bg-white p-6 rounded-xl shadow-lg min-h-[24rem] flex flex-col justify-center">
                    {activeView === 'plan' ? (
                       <>
                        {isGenerating ? (
                            <div className="flex flex-col items-center justify-center">
                                <Spinner />
                                <p className="mt-4 text-oxford-blue font-semibold">Generating your personalized curriculum...</p>
                                <p className="mt-2 text-sm text-gray-600">This may take a moment. The AI is crafting your learning journey!</p>
                            </div>
                        ) : activeUnit && curriculum && activeSemester ? (
                            <LearningModule 
                                unit={activeUnit} 
                                content={moduleContent} 
                                isLoading={isGeneratingModule}
                                error={moduleError}
                                onBack={handleBackToCurriculum}
                                semester={activeSemester}
                                examData={userData.exams || {}}
                                onTakeExam={handleTakeExam}
                                unitProgress={userData.unitProgress || {}}
                                onMarkAsComplete={handleMarkUnitAsComplete}
                            />
                        ) : curriculum && userData ? (
                            <CurriculumViewer 
                                curriculum={curriculum} 
                                onStartLearning={handleStartLearning} 
                                onTakeExam={handleTakeExam} 
                                examData={userData.exams || {}}
                                unitProgress={userData.unitProgress || {}}
                                onRequestUnitApproval={handleRequestUnitApproval}
                            />
                        ) : (
                            <CurriculumSetup onGenerate={handleGenerateCurriculum} error={error} />
                        )}
                       </>
                    ) : (
                       userData && <GradesViewer exams={userData.exams || {}} />
                    )}
              </div>
            </div>
          </>
        ) : (
           <div className="bg-white p-6 rounded-xl shadow-lg">
            <h3 className="text-xl font-semibold text-gray-800 mb-4 flex items-center">
              <AlertTriangle className="h-6 w-6 mr-3 text-oxford-gold" />
              Account Status
            </h3>
            <div className="flex items-center text-yellow-600">
              <Hourglass className="h-8 w-8 mr-3 animate-spin" />
              <div>
                <p className="font-bold text-lg">Pending Approval</p>
                <p className="text-sm text-gray-500">Your dashboard features will be available once an administrator approves your account.</p>
              </div>
            </div>
          </div>
        )}
      </main>
      {selectedExam && (
        <ExamModal
          exam={selectedExam}
          onClose={handleCloseExamModal}
          onConfirmPayment={handleConfirmPayment}
        />
      )}
    </div>
  );
};

export default LearnerDashboard;
