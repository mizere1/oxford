
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { createUserWithEmailAndPassword } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { auth, db } from '../services/firebase';
import type { UserData } from '../types';
import { ADMIN_EMAIL } from '../constants';
import { UserPlus } from 'lucide-react';

const SignUp: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      return setError('Passwords do not match');
    }
    setLoading(true);
    setError('');
    try {
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;
      
      const newUser: UserData = {
        uid: user.uid,
        email: user.email || '',
        role: user.email === ADMIN_EMAIL ? 'admin' : 'learner',
        approved: user.email === ADMIN_EMAIL, // Admin is auto-approved
        feeBalance: 500, // Default fee balance
      };

      await setDoc(doc(db, 'users', user.uid), newUser);
      navigate('/');
    } catch (err: any) {
      setError('Failed to create an account. The email might already be in use.');
      console.error(err);
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100 p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl p-8 space-y-6">
        <div className="text-center">
          <div className="inline-block bg-oxford-blue p-3 rounded-full mb-4">
            <UserPlus className="h-8 w-8 text-oxford-gold" />
          </div>
          <h1 className="text-3xl font-bold text-oxford-blue">Create an Account</h1>
          <p className="text-gray-600 mt-2">Join Oxford Home Study today</p>
        </div>
        
        {error && <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded-lg relative" role="alert">{error}</div>}
        
        <form onSubmit={handleSignUp} className="space-y-6">
          <div>
            <label htmlFor="email-signup" className="text-sm font-medium text-gray-700 block">Email Address</label>
            <input
              id="email-signup"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-oxford-blue focus:border-oxford-blue"
              required
            />
          </div>
          <div>
            <label htmlFor="password-signup" className="text-sm font-medium text-gray-700 block">Password</label>
            <input
              id="password-signup"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-oxford-blue focus:border-oxford-blue"
              required
            />
          </div>
          <div>
            <label htmlFor="confirm-password" className="text-sm font-medium text-gray-700 block">Confirm Password</label>
            <input
              id="confirm-password"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="mt-1 w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-oxford-blue focus:border-oxford-blue"
              required
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-oxford-blue text-white font-bold py-3 px-4 rounded-lg hover:bg-opacity-90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-oxford-blue disabled:bg-opacity-50 flex justify-center items-center"
          >
            {loading ? 'Creating Account...' : 'Sign Up'}
          </button>
        </form>

        <p className="text-center text-sm text-gray-600">
          Already have an account? <Link to="/login" className="font-medium text-oxford-blue hover:underline">Log in</Link>
        </p>
      </div>
    </div>
  );
};

export default SignUp;
