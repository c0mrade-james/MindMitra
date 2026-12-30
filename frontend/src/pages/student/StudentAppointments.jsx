import { forwardRef, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';
import toast from 'react-hot-toast';
import { CalendarDays, Plus, X, MapPin } from 'lucide-react';
import { appointmentApi } from '../../services/appointment.api';
import { recommendationApi } from '../../services/recommendation.api';
import Rating from '../../components/forms/Rating';
import { userApi } from '../../services/user.api';
import { useAuth } from '../../contexts/AuthContext';
import { useSocket } from '../../contexts/SocketContext';
import Card from '../../components/shared/Card';
import EmptyState from '../../components/shared/EmptyState';
import TextArea from '../../components/forms/TextArea';

const statusStyle = {
  pending: 'bg-amber-500/10 dark:bg-amber-400/10 text-amber-600 dark:text-amber-300',
  approved: 'bg-teal-600/10 dark:bg-sage-400/10 text-teal-700 dark:text-sage-300',
  in_session: 'bg-amber-500/15 dark:bg-amber-400/15 text-amber-700 dark:text-amber-300',
  completed: 'bg-teal-600/20 dark:bg-sage-400/15 text-teal-800 dark:text-sage-100',
  cancelled: 'bg-teal-600/5 dark:bg-white/[0.03] text-teal-600/50 dark:text-sage-400',
  rejected: 'bg-clay-500/10 dark:bg-[#e08b72]/10 text-clay-600 dark:text-[#e08b72]',
};

const DateInput = forwardRef(({ value, onClick }, ref) => (
  <button
    type="button"
    ref={ref}
    onClick={onClick}
    className="focus-ring w-full rounded-xl border border-teal-600/20 dark:border-white/10 bg-white dark:bg-ink-900 px-4 py-2.5 text-left text-sm text-teal-900 dark:text-sage-100 flex items-center justify-between gap-2"
  >
    <span className={`truncate ${!value ? 'text-teal-500 dark:text-sage-300' : ''}`}>{value || 'Select a date'}</span>
    <CalendarDays className="w-4 h-4 text-teal-600 dark:text-sage-300" />
  </button>
));

const StudentAppointments = () => {
  const { user, setUser } = useAuth();
  const { socket } = useSocket();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const preselectedCounselorId = searchParams.get('counselor');
  const [appointments, setAppointments] = useState([]);
  const [counselors, setCounselors] = useState([]);
  const [matches, setMatches] = useState([]);
  const [matchConcerns, setMatchConcerns] = useState([]);
  const [cityInput, setCityInput] = useState(user?.location?.city || '');
  const [locating, setLocating] = useState(false);
  const [editingCity, setEditingCity] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [availability, setAvailability] = useState({ slots: [], reason: null, loading: false });
  const [form, setForm] = useState({ counselor: '', preferredDate: null, timeSlot: '', consultationMode: 'online', reason: '' });
  const [rescheduleId, setRescheduleId] = useState('');
  const preselectedConsumedRef = useRef(false);

  const load = () => {
    Promise.all([
      appointmentApi.getMy(),
      userApi.getCounselors(),
      recommendationApi.getCounselorMatches().catch(() => ({ data: { data: {} } })),
    ])
      .then(([apptRes, userRes, matchRes]) => {
        setAppointments(apptRes.data.data);
        setCounselors(userRes.data.data || []);
        const matchData = matchRes.data?.data || {};
        setMatches(matchData.counselors || []);
        setMatchConcerns(matchData.concerns || []);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (!socket) return undefined;
    const handleNotification = (notification) => {
      if (!notification || notification.type === 'appointment') load();
    };
    socket.on('notification:new', handleNotification);
    return () => socket.off('notification:new', handleNotification);
  }, [socket]);

  useEffect(() => {
    setCityInput(user?.location?.city || '');
  }, [user?.location?.city]);

  useEffect(() => {
    if (preselectedConsumedRef.current || !preselectedCounselorId || counselors.length === 0) return;
    const selected = counselors.find((c) => c._id === preselectedCounselorId);
    if (!selected) return;
    preselectedConsumedRef.current = true;
    const modes = selected.counselorProfile?.consultationModes || [];
    setForm((prev) => ({
      ...prev,
      counselor: selected._id,
      consultationMode: modes.includes(prev.consultationMode) ? prev.consultationMode : (modes[0] || 'online'),
    }));
    setShowForm(true);
  }, [preselectedCounselorId, counselors]);

  const hasGpsLocation = user?.location?.latitude != null && user?.location?.longitude != null;

  const saveLocation = async (locationUpdate, successMessage) => {
    try {
      const res = await userApi.updateMyProfile({ location: locationUpdate });
      setUser(res.data.data);
      toast.success(successMessage || 'Location updated — showing nearest matches');
      load();
      return true;
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save location');
      return false;
    }
  };

  const detectCityName = async (latitude, longitude) => {
    try {
      const res = await userApi.reverseGeocode(latitude, longitude);
      return res.data?.data || {};
    } catch {
      return {};
    }
  };

  const handleDetectLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Location is not supported in this browser');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        const detected = await detectCityName(latitude, longitude);
        if (detected.city) setCityInput(detected.city);
        const locationUpdate = {
          latitude,
          longitude,
          ...(detected.city ? { city: detected.city } : {}),
          ...(detected.state ? { state: detected.state } : {}),
          ...(detected.pincode ? { pincode: detected.pincode } : {}),
        };
        const saved = await saveLocation(
          locationUpdate,
          detected.city ? `Location set to ${detected.city}` : 'Current location saved'
        );
        if (saved) setEditingCity(false);
        setLocating(false);
      },
      () => {
        setLocating(false);
        toast.error('Could not access your location. Enter your city instead.');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const handleSaveCity = () => {
    const city = cityInput.trim();
    if (!city) {
      toast.error('Enter your city first');
      return;
    }
    saveLocation({ city, state: '', pincode: '', latitude: null, longitude: null }, `Using ${city} for counselor matching`)
      .then((saved) => {
        if (saved) setEditingCity(false);
      });
  };

  const chooseCounselor = (counselor) => {
    const modes = counselor.consultationModes?.length ? counselor.consultationModes : ['online', 'offline', 'phone'];
    setForm((prev) => ({
      ...prev,
      counselor: counselor._id,
      consultationMode: modes.includes(prev.consultationMode) ? prev.consultationMode : modes[0],
    }));
    setShowForm(true);
  };

  const formatDateForApi = (date) => {
    if (!date) return '';
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Pre-fill form when rescheduling
  useEffect(() => {
    if (!rescheduleId) return;
    const appointment = appointments.find((a) => a._id === rescheduleId);
    if (appointment) {
      setForm({
        counselor: appointment.counselor.toString(),
        preferredDate: new Date(appointment.preferredDate),
        timeSlot: appointment.timeSlot,
        consultationMode: appointment.consultationMode,
        reason: appointment.reason,
      });
      setAvailability({ slots: [], reason: null, loading: false });
    }
  }, [rescheduleId, appointments]);

  const closeForm = () => {
    setShowForm(false);
    setRescheduleId('');
    setForm({ counselor: '', preferredDate: null, timeSlot: '', consultationMode: 'online', reason: '' });
    setAvailability({ slots: [], reason: null, loading: false });
  };

  const fetchAvailability = async (counselorId, dateValue) => {
    if (!counselorId || !dateValue) {
      setAvailability({ slots: [], reason: null, loading: false });
      return;
    }

    const date = dateValue instanceof Date ? dateValue : new Date(dateValue);
    if (Number.isNaN(date.getTime())) {
      setAvailability({ slots: [], reason: 'error', loading: false });
      return;
    }

    const dateStr = formatDateForApi(date);
    setAvailability((prev) => ({ ...prev, loading: true }));

    try {
      const res = await userApi.getCounselorAvailability(counselorId, dateStr);
      setAvailability({ slots: res.data.data.slots || [], reason: res.data.data.reason || null, loading: false });
    } catch (err) {
      setAvailability({ slots: [], reason: 'error', loading: false });
    }
  };

  useEffect(() => {
    setForm((prev) => ({ ...prev, timeSlot: '' }));
    if (form.counselor && form.preferredDate) {
      fetchAvailability(form.counselor, form.preferredDate);
    } else {
      setAvailability({ slots: [], reason: null, loading: false });
    }
  }, [form.counselor, form.preferredDate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.preferredDate && form.timeSlot) {
      const [sh, sm] = form.timeSlot.split('-')[0].split(':').map(Number);
      const slotStart = new Date(form.preferredDate);
      slotStart.setHours(sh, sm, 0, 0);
      if (Number.isNaN(slotStart.getTime()) || slotStart.getTime() <= Date.now()) {
        toast.error('This slot is in the past. Please choose a future available slot.');
        setForm((prev) => ({ ...prev, timeSlot: '' }));
        fetchAvailability(form.counselor, form.preferredDate);
        return;
      }
    }
    const selected = counselors.find((c) => c._id === form.counselor);
    const fee = selected?.counselorProfile?.consultationFee || 0;
    const booking = {
      counselor: form.counselor,
      preferredDate: form.preferredDate,
      timeSlot: form.timeSlot,
      consultationMode: form.consultationMode,
      reason: form.reason,
    };

    const existing = rescheduleId ? appointments.find((a) => a._id === rescheduleId) : null;
    const needsPayment = fee > 0 && (!rescheduleId || existing?.paymentStatus !== 'paid');

    if (needsPayment) {
      const pending = {
        booking,
        fee,
        counselorName: selected?.name || 'Counselor',
        counselorSpecialization: selected?.counselorProfile?.specialization || [],
        rescheduleId: rescheduleId || '',
      };
      try {
        sessionStorage.setItem('mindmitra_pending_payment', JSON.stringify(pending));
      } catch {
        // Fall back to router state if storage is unavailable.
      }
      navigate('/dashboard/student/payment', { state: pending });
      return;
    }

    setSubmitting(true);
    try {
      if (rescheduleId) {
        await appointmentApi.reschedule(rescheduleId, booking);
        toast.success('Appointment rescheduled');
      } else {
        await appointmentApi.create(booking);
        toast.success('Appointment requested');
      }
      closeForm();
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to request appointment');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRate = async (id, value, feedback) => {
    try {
      await appointmentApi.rate(id, { rating: value, feedback });
      toast.success('Thanks for the rating');
      load();
    } catch (err) {
      toast.error('Failed to submit rating');
    }
  };

  const handleCancel = async (id) => {
    try {
      await appointmentApi.cancel(id);
      toast.success('Appointment cancelled');
      load();
    } catch (err) {
      toast.error('Failed to cancel appointment');
    }
  };

  const selectedCounselor = counselors.find((c) => c._id === form.counselor);

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-xl font-semibold text-teal-900 dark:text-sage-100">Appointments</h1>
        <button onClick={() => (showForm ? closeForm() : setShowForm(true))} className="btn btn-sm bg-teal-600 dark:bg-sage-400 hover:bg-teal-700 dark:hover:bg-sage-300 text-white dark:text-ink-950 border-none rounded-full gap-1">
          {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          {showForm ? 'Cancel' : 'Request appointment'}
        </button>
      </div>

      <Card>
        {hasGpsLocation && user?.location?.city && !editingCity ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <MapPin className="w-5 h-5 text-teal-600 dark:text-sage-300 mt-0.5 flex-shrink-0" />
              <div>
                <p className="text-sm font-semibold text-teal-900 dark:text-sage-100">
                  {user.location.city}{user.location.state ? `, ${user.location.state}` : ''}
                </p>
                <p className="text-xs text-teal-600/70 dark:text-sage-300 mt-0.5">
                  Using your current location for nearest counselor matching{user.location.pincode ? ` · ${user.location.pincode}` : ''}.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={handleDetectLocation} disabled={locating} className="btn btn-sm bg-teal-600 dark:bg-sage-400 hover:bg-teal-700 dark:hover:bg-sage-300 text-white dark:text-ink-950 border-none rounded-xl gap-1.5">
                <MapPin className="w-4 h-4" /> {locating ? 'Locating…' : 'Update location'}
              </button>
              <button type="button" onClick={() => setEditingCity(true)} className="btn btn-sm bg-white dark:bg-ink-900 border border-teal-600/20 dark:border-white/10 text-teal-700 dark:text-sage-100 rounded-xl">
                Change city
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-1 min-w-[180px] flex-col gap-1.5">
                <label className="text-sm font-medium text-teal-800 dark:text-sage-100/90">Your city</label>
                <input
                  value={cityInput}
                  onChange={(e) => setCityInput(e.target.value)}
                  placeholder="e.g. Noida"
                  className="focus-ring w-full rounded-xl border border-teal-600/20 dark:border-white/10 bg-white dark:bg-ink-900 px-4 py-2.5 text-sm text-teal-900 dark:text-sage-100"
                />
              </div>
              <button type="button" onClick={handleSaveCity} className="btn btn-sm bg-teal-600 dark:bg-sage-400 hover:bg-teal-700 dark:hover:bg-sage-300 text-white dark:text-ink-950 border-none rounded-xl">Save city</button>
              <button type="button" onClick={handleDetectLocation} disabled={locating} className="btn btn-sm bg-white dark:bg-ink-900 border border-teal-600/20 dark:border-white/10 text-teal-700 dark:text-sage-100 rounded-xl gap-1.5">
                <MapPin className="w-4 h-4" /> {locating ? 'Locating…' : 'Use my current location'}
              </button>
              {hasGpsLocation && (
                <button type="button" onClick={() => setEditingCity(false)} className="btn btn-sm bg-transparent border border-teal-600/20 dark:border-white/10 text-teal-700 dark:text-sage-100 rounded-xl">
                  Cancel
                </button>
              )}
            </div>
            <p className="text-xs text-teal-600/70 dark:text-sage-300 mt-3">
              {locating
                ? 'Detecting your city from GPS…'
                : hasGpsLocation
                  ? 'GPS saved, but city was not detected. Enter your city or tap “Update location” to try again.'
                  : 'Set your city or use your current location so we can suggest the nearest counselors.'}
            </p>
          </>
        )}
      </Card>

      {(matches.length > 0 || matchConcerns.length > 0) && (
        <Card>
          <h2 className="font-display font-semibold text-teal-900 dark:text-sage-100 mb-3">Best counselor matches for you</h2>
          {matchConcerns.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-3">
              {matchConcerns.map((concern) => (
                <span key={concern.tag} className="text-xs px-2.5 py-1 rounded-full bg-teal-600/10 dark:bg-sage-400/10 text-teal-700 dark:text-sage-200">
                  {concern.label}
                </span>
              ))}
            </div>
          )}
          {matches.length === 0 ? (
            <p className="text-sm text-teal-600/70 dark:text-sage-300">No counselors are registered yet.</p>
          ) : (
            <div className="space-y-3">
              {matches.map((c) => (
                <div key={c._id} className="rounded-xl border border-teal-600/10 dark:border-white/[0.06] p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-sm text-teal-900 dark:text-sage-100">
                        {c.name}
                        <span className="ml-2 text-[10px] uppercase tracking-wide px-2 py-0.5 rounded-full bg-teal-600/10 dark:bg-sage-400/10 text-teal-700 dark:text-sage-200 align-middle">
                          {c.matchLabel}
                        </span>
                      </p>
                      <p className="text-xs text-teal-600/70 dark:text-sage-300">
                        {[c.qualification, c.yearsOfExperience ? `${c.yearsOfExperience} yrs` : null, c.averageRating > 0 ? `★ ${c.averageRating} (${c.ratingCount})` : null].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <button type="button" onClick={() => chooseCounselor(c)} className="btn btn-sm bg-teal-600 dark:bg-sage-400 hover:bg-teal-700 dark:hover:bg-sage-300 text-white dark:text-ink-950 border-none rounded-xl">
                      Book
                    </button>
                  </div>
                  <p className="text-xs text-teal-700 dark:text-sage-300 mt-1">
                    {c.specialization?.slice(0, 4).join(', ')}
                    {c.specialization?.length > 4 ? '…' : ''}
                    {c.locationText ? ` · ${c.locationText}` : ''}
                    {c.officeLocation ? ` · ${c.officeLocation}` : ''}
                    {c.college ? ` · ${c.college}` : ''}
                  </p>
                  <p className="text-xs text-teal-600/70 dark:text-sage-300 mt-1">
                    {c.consultationModes?.length ? `Modes: ${c.consultationModes.join(', ')}` : ''}
                    {c.consultationFee > 0 ? ` · Fee: ₹${c.consultationFee}` : ' · Free'}
                  </p>
                  {c.matchReasons?.length > 0 && (
                    <p className="text-xs text-teal-600/60 dark:text-sage-300 mt-1">{c.matchReasons.join(' · ')}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {showForm && (
        <Card>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-teal-800 dark:text-sage-100/90">Counselor</label>
              <select
                required
                value={form.counselor}
                onChange={(e) => setForm({ ...form, counselor: e.target.value })}
                className="focus-ring w-full rounded-xl border border-teal-600/20 dark:border-white/10 bg-white dark:bg-ink-900 px-4 py-2.5 text-sm text-teal-900 dark:text-sage-100"
              >
                <option value="">Select a counselor</option>
                {counselors.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                    {c.counselorProfile?.specialization?.length ? ` — ${c.counselorProfile.specialization.slice(0, 2).join(', ')}` : ''}
                    {c.counselorProfile?.locationText ? ` (${c.counselorProfile.locationText})` : ''}
                  </option>
                ))}
              </select>
            </div>
            {selectedCounselor && (
              <div className="rounded-xl border border-teal-600/10 dark:border-white/[0.06] bg-teal-600/5 dark:bg-white/[0.03] p-3 text-xs text-teal-700 dark:text-sage-300 space-y-1">
                <p>
                  <span className="font-medium">Specializations:</span>{' '}
                  {selectedCounselor.counselorProfile?.specialization?.join(', ') || 'Not listed'}
                </p>
                <p>
                  <span className="font-medium">Modes:</span>{' '}
                  {selectedCounselor.counselorProfile?.consultationModes?.join(', ') || 'Not listed'}
                  {selectedCounselor.counselorProfile?.consultationFee > 0
                    ? ` · Fee: ₹${selectedCounselor.counselorProfile.consultationFee}`
                    : ' · Free'}
                </p>
                {(selectedCounselor.counselorProfile?.locationText || selectedCounselor.counselorProfile?.officeLocation) && (
                  <p>
                    <span className="font-medium">Location:</span>{' '}
                    {[selectedCounselor.counselorProfile?.locationText, selectedCounselor.counselorProfile?.officeLocation].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-teal-800 dark:text-sage-100/90">Preferred date</label>
              <DatePicker
                selected={form.preferredDate}
                onChange={(date) => setForm({ ...form, preferredDate: date })}
                minDate={new Date()}
                dateFormat="yyyy-MM-dd"
                customInput={<DateInput />}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-teal-800 dark:text-sage-100/90">Time slot</label>
              {availability.loading ? (
                <span className="text-sm text-teal-700 dark:text-sage-300">Loading available slots…</span>
              ) : !form.counselor ? (
                <span className="text-sm text-teal-700 dark:text-sage-300">Select a counselor first.</span>
              ) : !form.preferredDate ? (
                <span className="text-sm text-teal-700 dark:text-sage-300">Select a date to view available slots.</span>
              ) : availability.reason === 'not_working_day' ? (
                <span className="text-sm text-red-600 dark:text-[#e08b72]">Counselor is not available on that day.</span>
              ) : availability.reason === 'error' ? (
                <span className="text-sm text-red-600 dark:text-[#e08b72]">Unable to load availability. Try another date.</span>
              ) : availability.slots.length === 0 ? (
                <span className="text-sm text-teal-700 dark:text-sage-300">No available slots for this counselor on that date.</span>
              ) : (
                <select
                  required
                  value={form.timeSlot}
                  onChange={(e) => setForm({ ...form, timeSlot: e.target.value })}
                  className="focus-ring w-full rounded-xl border border-teal-600/20 dark:border-white/10 bg-white dark:bg-ink-900 px-4 py-2.5 text-sm text-teal-900 dark:text-sage-100"
                >
                  <option value="">Select a time slot</option>
                  {availability.slots.map((slot) => (
                    <option key={slot.slot} value={slot.slot} disabled={!slot.available}>
                      {slot.slot}{!slot.available ? (slot.past ? ' (past)' : ' (booked)') : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-teal-800 dark:text-sage-100/90">Consultation mode</label>
              <select
                required
                value={form.consultationMode}
                onChange={(e) => setForm({ ...form, consultationMode: e.target.value })}
                className="focus-ring w-full rounded-xl border border-teal-600/20 dark:border-white/10 bg-white dark:bg-ink-900 px-4 py-2.5 text-sm text-teal-900 dark:text-sage-100"
              >
                <option value="online">Online</option>
                <option value="offline">Offline</option>
                <option value="phone">Phone</option>
              </select>
            </div>
            <TextArea label="Reason for visit" rows={3} required value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            <button type="submit" disabled={submitting} className="btn bg-teal-600 dark:bg-sage-400 hover:bg-teal-700 dark:hover:bg-sage-300 text-white dark:text-ink-950 border-none rounded-xl">
              {submitting ? <span className="loading loading-spinner loading-sm" /> : showForm && rescheduleId ? 'Reschedule' : 'Request appointment'}
            </button>
          </form>
        </Card>
      )}

      {loading ? (
        <span className="loading loading-spinner text-teal-600 dark:text-sage-300" />
      ) : appointments.length === 0 ? (
        <EmptyState icon={CalendarDays} title="No appointments yet" message="Request time with a counselor whenever you're ready." />
      ) : (
        <div className="space-y-3">
          {appointments.map((a) => (
            <Card key={a._id} className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <p className="font-semibold text-sm text-teal-900 dark:text-sage-100">{a.counselor?.name}</p>
                <p className="text-xs text-teal-600/70 dark:text-sage-300">{new Date(a.preferredDate).toLocaleDateString()} · {a.timeSlot}</p>
                <p className="text-xs text-teal-700/60 dark:text-sage-300 mt-1 max-w-xs">{a.reason}</p>
                {a.consultationFee > 0 && (
                  <p className="text-xs text-teal-600/70 dark:text-sage-300 mt-1">
                    Fee: ₹{a.consultationFee} · {a.paymentStatus === 'paid' ? `Paid${a.paymentMethod ? ` (${a.paymentMethod})` : ''}` : 'Payment pending'}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-3">
                <span className={`text-xs px-2.5 py-1 rounded-full capitalize font-medium ${statusStyle[a.status]}`}>{(a.status || '').replace('_', ' ')}</span>
                {a.status === 'in_session' && a.sessionId && (
                  <button
                    onClick={() => navigate(`/session/${a.sessionId}`)}
                    className="btn btn-sm bg-teal-600 dark:bg-sage-400 hover:bg-teal-700 dark:hover:bg-sage-300 text-white dark:text-ink-950 border-none rounded-full"
                  >
                    Join session
                  </button>
                )}
                {a.status === 'pending' && (
                  <>
                    <button onClick={() => handleCancel(a._id)} className="text-xs text-clay-600 dark:text-[#e08b72] hover:underline">Cancel</button>
                    <button onClick={() => { setRescheduleId(a._id); setShowForm(true); }} className="text-xs text-teal-600 dark:text-sage-300 hover:underline ml-2">Reschedule</button>
                  </>
                )}
              </div>
                {a.status === 'completed' && !a.rating && (
                  <div className="mt-3">
                    <p className="text-sm text-teal-700 dark:text-sage-300 mb-2">Rate your session</p>
                    <Rating onSubmit={(value, feedback) => handleRate(a._id, value, feedback)} />
                  </div>
                )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

export default StudentAppointments;