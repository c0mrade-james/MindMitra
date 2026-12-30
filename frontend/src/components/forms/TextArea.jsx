const TextArea = ({ label, error, className = '', ...props }) => (
  <div className="flex flex-col gap-1.5">
    {label && <label className="text-sm font-medium text-teal-800 dark:text-sage-100/90">{label}</label>}
    <textarea
      className={`focus-ring w-full rounded-xl border border-teal-600/20 dark:border-white/10 bg-white dark:bg-ink-900 px-4 py-2.5 text-sm text-teal-900 dark:text-sage-100 placeholder:text-teal-600/40 dark:placeholder:text-sage-400 ${error ? 'border-clay-500 dark:border-[#e08b72]/60' : ''} ${className}`}
      {...props}
    />
    {error && <span className="text-xs text-clay-600 dark:text-[#e08b72]">{error}</span>}
  </div>
);

export default TextArea;
