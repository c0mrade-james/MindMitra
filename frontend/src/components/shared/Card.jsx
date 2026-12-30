const Card = ({ children, className = '' }) => (
  <div className={`bg-sand-50 dark:bg-ink-800 dark:ring-1 dark:ring-white/[0.06] dark:shadow-none rounded-2xl shadow-card p-6 ${className}`}>{children}</div>
);

export default Card;
