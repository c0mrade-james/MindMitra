import { Link } from 'react-router-dom';
import { Heart } from 'lucide-react';

const NotFoundPage = () => (
  <div className="min-h-screen flex items-center justify-center bg-sand-100 dark:bg-ink-900 px-6 text-center">
    <div>
      <Heart className="w-10 h-10 fill-amber-500 text-amber-500 mx-auto mb-4" strokeWidth={1.5} />
      <h1 className="font-display text-5xl font-semibold text-teal-900 dark:text-sage-50 mb-3">404</h1>
      <p className="text-teal-700/70 dark:text-sage-300 mb-6">This page doesn't exist.</p>
      <Link to="/" className="btn bg-teal-600 dark:bg-sage-400 text-white dark:text-ink-950 border-none rounded-full px-6">Go home</Link>
    </div>
  </div>
);

export default NotFoundPage;
