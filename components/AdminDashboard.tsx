import React, { useState, useEffect, useCallback } from 'react';
import { collection, getDocs, query, updateDoc, doc, where, deleteDoc, writeBatch } from 'firebase/firestore';
import { db } from '../services/firebase';
import type { UserData, ExamAttempt, UnitProgress } from '../types';
import Header from './Header';
import Spinner from './Spinner';
import { Users, Check, Clock, Edit, BookCheck, Award } from 'lucide-react';
import GradeEntryModal from './GradeEntryModal';

interface ExamRequest extends ExamAttempt {
    userEmail: string;
    userId: string;
}

interface UnitRequest extends UnitProgress {
    userEmail: string;
    userId: string;
}

const AdminDashboard: React.FC = () => {
  const [learners, setLearners] = useState<UserData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'approved' | 'pending'>('all');
  const [activeTab, setActiveTab] = useState<'learners' | 'exams' | 'units'>('learners');

  const [examRequests, setExamRequests] = useState<ExamRequest[]>([]);
  const [loadingExams, setLoadingExams] = useState(true);

  const [unitRequests, setUnitRequests] = useState<UnitRequest[]>([]);
  const [loadingUnits, setLoadingUnits] = useState(true);
  
  const [isGradeModalOpen, setIsGradeModalOpen] = useState(false);
  const [editingLearner, setEditingLearner] = useState<UserData | null>(null);

  const fetchLearners = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const usersCollection = collection(db, 'users');
      const q = query(usersCollection, where("role", "==", "learner"));
      const querySnapshot = await getDocs(q);
      const learnersData = querySnapshot.docs.map(doc => doc.data() as UserData);
      setLearners(learnersData);
    } catch (err) {
      setError('Failed to fetch learners data.');
      console.error(err);
    }
    setLoading(false);
  }, []);

  const fetchExamRequests = useCallback(async () => {
      setLoadingExams(true);
      setError('');
      try {
          const requestsCollection = collection(db, 'examApprovals');
          const q = query(requestsCollection, where('status', '==', 'pending_approval'));
          const querySnapshot = await getDocs(q);
          const requests = querySnapshot.docs.map(doc => doc.data() as ExamRequest);
          setExamRequests(requests);
      } catch (err) {
          setError('Failed to fetch exam approval requests.');
          console.error(err);
      }
      setLoadingExams(false);
  }, []);
  
  const fetchUnitRequests = useCallback(async () => {
      setLoadingUnits(true);
      setError('');
      try {
          const requestsCollection = collection(db, 'unitApprovals');
          const q = query(requestsCollection, where('status', '==', 'pending_approval'));
          const querySnapshot = await getDocs(q);
          const requests = querySnapshot.docs.map(doc => doc.data() as UnitRequest);
          setUnitRequests(requests);
      } catch (err) {
          setError('Failed to fetch unit approval requests.');
          console.error(err);
      }
      setLoadingUnits(false);
  }, []);


  useEffect(() => {
    if (activeTab === 'learners') {
        fetchLearners();
    } else if (activeTab === 'exams') {
        fetchExamRequests();
    } else if (activeTab === 'units') {
        fetchUnitRequests();
    }
  }, [activeTab, fetchLearners, fetchExamRequests, fetchUnitRequests]);

  const handleApproveLearner = async (uid: string) => {
    try {
      const userDoc = doc(db, 'users', uid);
      await updateDoc(userDoc, { approved: true });
      setLearners(prevLearners =>
        prevLearners.map(learner =>
          learner.uid === uid ? { ...learner, approved: true } : learner
        )
      );
    } catch (err) {
      setError('Failed to approve learner.');
      console.error(err);
    }
  };
  
  const handleApproveExam = async (userId: string, examId: string) => {
    try {
        const examRef = doc(db, 'users', userId, 'exams', examId);
        await updateDoc(examRef, { status: 'ready_to_take' });

        const approvalRef = doc(db, 'examApprovals', examId);
        await deleteDoc(approvalRef);

        setExamRequests(prev => prev.filter(req => req.id !== examId));
    } catch(err) {
        setError('Failed to approve exam.');
        console.error(err);
    }
  };
  
  const handleApproveUnit = async (userId: string, unitId: string) => {
    try {
        const unitRef = doc(db, 'users', userId, 'units', unitId);
        await updateDoc(unitRef, { status: 'approved' });

        const approvalRef = doc(db, 'unitApprovals', unitId);
        await deleteDoc(approvalRef);

        setUnitRequests(prev => prev.filter(req => !(req.userId === userId && req.id === unitId)));
    } catch(err) {
        setError('Failed to approve unit.');
        console.error(err);
    }
  };
  
  const handleOpenGradeModal = (learner: UserData) => {
      setEditingLearner(learner);
      setIsGradeModalOpen(true);
  };

  const handleCloseGradeModal = () => {
      setEditingLearner(null);
      setIsGradeModalOpen(false);
  };

  const handleSaveGrades = async (learnerId: string, grades: { [examId: string]: { score: number | string } }) => {
      try {
          const batch = writeBatch(db);
          Object.entries(grades).forEach(([examId, gradeInfo]) => {
              const score = Number(gradeInfo.score);
              if (!isNaN(score) && score >= 0 && score <= 100) {
                  const examRef = doc(db, 'users', learnerId, 'exams', examId);
                  batch.update(examRef, { score: score, status: 'completed' });
              }
          });
          await batch.commit();
          alert('Grades saved successfully!');
          handleCloseGradeModal();
      } catch (err) {
          setError('Failed to save grades.');
          console.error(err);
      }
  };

  const filteredLearners = learners.filter(learner => {
    if (filter === 'approved') return learner.approved;
    if (filter === 'pending') return !learner.approved;
    return true;
  });

  const renderLearnerManagement = () => (
    <>
      <div className="flex justify-between items-center p-6 border-b border-gray-200">
        <h3 className="text-xl font-semibold text-gray-800 flex items-center">
          <Users className="h-6 w-6 mr-3 text-oxford-blue" />
          Learner Management ({filteredLearners.length})
        </h3>
         <div className="flex space-x-2 bg-gray-200 p-1 rounded-lg">
             <button onClick={() => setFilter('all')} className={`px-3 py-1 text-sm font-medium rounded-md ${filter === 'all' ? 'bg-oxford-blue text-white' : 'text-gray-600'}`}>All</button>
             <button onClick={() => setFilter('pending')} className={`px-3 py-1 text-sm font-medium rounded-md ${filter === 'pending' ? 'bg-oxford-blue text-white' : 'text-gray-600'}`}>Pending</button>
             <button onClick={() => setFilter('approved')} className={`px-3 py-1 text-sm font-medium rounded-md ${filter === 'approved' ? 'bg-oxford-blue text-white' : 'text-gray-600'}`}>Approved</button>
          </div>
      </div>
      {loading ? (
        <div className="flex justify-center items-center p-12"><Spinner /></div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
             <thead className="bg-gray-50">
                  <tr>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Email</th>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Action</th>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Grades</th>
                  </tr>
                </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filteredLearners.length > 0 ? filteredLearners.map(learner => (
                <tr key={learner.uid}>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{learner.email}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm">
                    {learner.approved ? (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                        <Check className="h-3 w-3 mr-1"/> Approved
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800">
                        <Clock className="h-3 w-3 mr-1"/> Pending
                      </span>
                    )}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                    {!learner.approved && (
                      <button
                        onClick={() => handleApproveLearner(learner.uid)}
                        className="bg-green-600 text-white hover:bg-green-700 font-bold py-2 px-4 rounded-lg transition-colors duration-300 flex items-center text-xs"
                      >
                        <Check className="h-4 w-4 mr-1"/> Approve
                      </button>
                    )}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                    <button
                      onClick={() => handleOpenGradeModal(learner)}
                      className="bg-oxford-blue text-white hover:bg-opacity-90 font-bold py-2 px-4 rounded-lg transition-colors duration-300 flex items-center text-xs"
                    >
                      <Award className="h-4 w-4 mr-1"/> Edit Grades
                    </button>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={4} className="text-center py-10 text-gray-500">No learners found for this filter.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  );

  const renderExamApprovals = () => (
     <>
      <div className="p-6 border-b border-gray-200">
        <h3 className="text-xl font-semibold text-gray-800 flex items-center">
          <Edit className="h-6 w-6 mr-3 text-oxford-blue" />
          Exam Approvals ({examRequests.length})
        </h3>
      </div>
      {loadingExams ? (
        <div className="flex justify-center items-center p-12"><Spinner /></div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
             <thead className="bg-gray-50">
                <tr>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Learner Email</th>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Exam</th>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Cost</th>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Action</th>
                </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {examRequests.length > 0 ? examRequests.map(req => (
                <tr key={req.id}>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{req.userEmail}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{`Semester ${req.semester} - ${req.type}`}</td>
                   <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">K{req.cost.toLocaleString()}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                    <button
                      onClick={() => handleApproveExam(req.userId, req.id)}
                      className="bg-green-600 text-white hover:bg-green-700 font-bold py-2 px-4 rounded-lg transition-colors duration-300 flex items-center text-xs"
                    >
                      <Check className="h-4 w-4 mr-1"/> Approve Exam
                    </button>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={4} className="text-center py-10 text-gray-500">No pending exam approvals.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  );

  const renderUnitApprovals = () => (
     <>
      <div className="p-6 border-b border-gray-200">
        <h3 className="text-xl font-semibold text-gray-800 flex items-center">
          <BookCheck className="h-6 w-6 mr-3 text-oxford-blue" />
          Unit Approvals ({unitRequests.length})
        </h3>
      </div>
      {loadingUnits ? (
        <div className="flex justify-center items-center p-12"><Spinner /></div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
             <thead className="bg-gray-50">
                <tr>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Learner Email</th>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Unit</th>
                    <th scope="col" className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Action</th>
                </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {unitRequests.length > 0 ? unitRequests.map(req => (
                <tr key={req.id}>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{req.userEmail}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-700">{`S${req.semester} U${req.unit}: ${req.title}`}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                    <button
                      onClick={() => handleApproveUnit(req.userId, req.id)}
                      className="bg-green-600 text-white hover:bg-green-700 font-bold py-2 px-4 rounded-lg transition-colors duration-300 flex items-center text-xs"
                    >
                      <Check className="h-4 w-4 mr-1"/> Approve Unit
                    </button>
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={3} className="text-center py-10 text-gray-500">No pending unit approvals.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  );

  return (
    <div className="min-h-screen bg-gray-100">
      <Header />
      <main className="container mx-auto p-4 sm:p-6 lg:p-8">
        <h2 className="text-3xl font-bold text-oxford-blue mb-6">Admin Dashboard</h2>
        
        {error && <div className="bg-red-100 text-red-700 p-4 rounded-lg mb-4">{error}</div>}

        <div className="mb-4 border-b border-gray-200">
            <nav className="-mb-px flex space-x-8" aria-label="Tabs">
                <button
                    onClick={() => setActiveTab('learners')}
                    className={`${activeTab === 'learners' ? 'border-oxford-blue text-oxford-blue' : 'border-transparent text-gray-500 hover:text-gray-700'} whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm`}
                >
                    Learner Management
                </button>
                <button
                    onClick={() => setActiveTab('exams')}
                    className={`${activeTab === 'exams' ? 'border-oxford-blue text-oxford-blue' : 'border-transparent text-gray-500 hover:text-gray-700'} whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm`}
                >
                    Exam Approvals
                </button>
                 <button
                    onClick={() => setActiveTab('units')}
                    className={`${activeTab === 'units' ? 'border-oxford-blue text-oxford-blue' : 'border-transparent text-gray-500 hover:text-gray-700'} whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm`}
                >
                    Unit Approvals
                </button>
            </nav>
        </div>

        <div className="bg-white rounded-xl shadow-lg overflow-hidden">
            {activeTab === 'learners' && renderLearnerManagement()}
            {activeTab === 'exams' && renderExamApprovals()}
            {activeTab === 'units' && renderUnitApprovals()}
        </div>
      </main>
      {isGradeModalOpen && editingLearner && (
        <GradeEntryModal 
            learner={editingLearner}
            isOpen={isGradeModalOpen}
            onClose={handleCloseGradeModal}
            onSave={handleSaveGrades}
        />
    )}
    </div>
  );
};

export default AdminDashboard;