import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Heart } from 'lucide-react';
import toast from 'react-hot-toast';
import { authApi } from '../../services/auth.api';
import Input from '../../components/forms/Input';

const ResetPasswordPage = () => {
  const { token } = useParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    if (password.length < 8) return toast.error('Password must be at least 8 characters');
    if (!/\d/.test(password)) return toast.error('Password must contain a number');
    if (password !== confirmPassword) return toast.error('Passwords do not match');
    setSubmitting(true);
    try {
      await authApi.resetPassword(token, password);
      toast.success('Password reset! Please log in.');
      navigate('/login');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Reset link is invalid or expired');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-sand-100 dark:bg-ink-900 px-6 py-12">
      <div className="w-full max-w-md">
        <Link to="/" className="flex items-center justify-center gap-2 font-display text-2xl font-semibold text-teal-600 dark:text-sage-300 mb-8">
          <Heart className="w-7 h-7 fill-amber-500 text-amber-500" strokeWidth={1.5} />
          MindMitra
        </Link>
        <div className="bg-sand-50 dark:bg-ink-800 rounded-3xl shadow-soft dark:shadow-none dark:ring-1 dark:ring-white/[0.06] p-8">
          <h1 className="font-display text-2xl font-semibold text-teal-900 dark:text-sage-50 mb-1">Set a new password</h1>
          <p className="text-sm text-teal-700/70 dark:text-sage-400 mb-6">Choose something you haven't used before.</p>
          <form onSubmit={onSubmit} className="space-y-4">
            <Input label="New password" type="password" placeholder="At least 8 characters, include a number" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <Input label="Confirm new password" type="password" placeholder="Repeat your new password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />
            <button type="submit" disabled={submitting} className="btn w-full bg-teal-600 dark:bg-sage-400 hover:bg-teal-700 dark:hover:bg-sage-300 text-white dark:text-ink-950 border-none rounded-xl">
              {submitting ? <span className="loading loading-spinner loading-sm" /> : 'Reset password'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default ResetPasswordPage;
