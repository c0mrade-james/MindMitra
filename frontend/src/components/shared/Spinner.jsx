const Spinner = ({ full = false }) => (
  <div className={`flex items-center justify-center ${full ? 'min-h-screen' : 'py-10'}`}>
    <span className="loading loading-spinner loading-lg text-teal-600 dark:text-sage-300" />
  </div>
);

export default Spinner;
