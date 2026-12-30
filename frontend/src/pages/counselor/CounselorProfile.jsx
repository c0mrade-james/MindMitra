import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Save, MapPin, Star } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { userApi } from '../../services/user.api';
import { authApi } from '../../services/auth.api';
import Card from '../../components/shared/Card';
import Input from '../../components/forms/Input';
import TextArea from '../../components/forms/TextArea';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MODES = ['online', 'offline', 'phone'];
const SPECIALIZATION_KEYWORDS = [
  'Anxiety', 'Depression', 'Stress', 'Exam Stress', 'Academic Pressure', 'Sleep Issues',
  'Relationships', 'Family Conflict', 'Grief', 'Trauma', 'Self-Esteem', 'Anger Management',
  'Panic Attacks', 'Social Anxiety', 'OCD', 'ADHD', 'Loneliness', 'Career Counseling',
  'Substance Use', 'Eating Disorders',
];

const parseCoord = (value) => {
  if (value === '' || value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

const CounselorProfile = () => {
  const { setUser } = useAuth();
  const [form, setForm] = useState({
    qualification: '', specialization: [], yearsOfExperience: 0, languages: '', bio: '',
    consultationModes: [], workingDays: [], workingHours: { start: '09:00', end: '17:00' },
    slotDurationMinutes: 30, consultationFee: 0, phone: '', officeLocation: '', meetingLink: '',
    city: '', state: '', pincode: '', latitude: '', longitude: '',
  });
  const [rating, setRating] = useState({ averageRating: 0, ratingCount: 0 });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    authApi.me().then(async (res) => {
      const me = res.data.data;
      const p = me.counselorProfile || {};
      setForm((f) => ({
        ...f,
        ...p,
        specialization: Array.isArray(p.specialization) ? p.specialization : [],
        languages: (p.languages || []).join(', '),
        workingHours: p.workingHours || { start: '09:00', end: '17:00' },
        city: p.city || '',
        state: p.state || '',
        pincode: p.pincode || '',
        latitude: p.latitude ?? '',
        longitude: p.longitude ?? '',
      }));
      try {
        const profileRes = await userApi.getCounselorProfile(me._id);
        const cp = profileRes.data?.data?.counselorProfile || {};
        setRating({
          averageRating: cp.averageRating || 0,
          ratingCount: cp.ratingCount || 0,
        });
      } catch {
        // Rating summary is optional; the form still works without it.
      }
    }).finally(() => setLoading(false));
  }, []);

  const specializationOptions = [...new Set([...SPECIALIZATION_KEYWORDS, ...form.specialization])];

  const toggleArrayField = (field, value) => {
    setForm((f) => ({
      ...f,
      [field]: f[field].includes(value) ? f[field].filter((v) => v !== value) : [...f[field], value],
    }));
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Location is not supported in this browser');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        let detected = {};
        try {
          const geo = await userApi.reverseGeocode(latitude, longitude);
          detected = geo.data?.data || {};
        } catch {
          // Coordinates still work for distance matching without a city name.
        }
        setForm((f) => ({
          ...f,
          latitude,
          longitude,
          ...(detected.city ? { city: detected.city } : {}),
          ...(detected.state ? { state: detected.state } : {}),
          ...(detected.pincode ? { pincode: detected.pincode } : {}),
        }));
        toast.success(
          detected.city
            ? `Location set to ${detected.city} — save profile to apply`
            : 'Location captured — save profile to apply'
        );
        setLocating(false);
      },
      () => {
        setLocating(false);
        toast.error('Could not access your location');
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        specialization: form.specialization,
        languages: form.languages.split(',').map((s) => s.trim()).filter(Boolean),
        yearsOfExperience: Number(form.yearsOfExperience),
        slotDurationMinutes: 30,
        consultationFee: Number(form.consultationFee),
        latitude: parseCoord(form.latitude),
        longitude: parseCoord(form.longitude),
      };
      const res = await userApi.updateMyCounselorProfile(payload);
      setUser(res.data.data);
      toast.success('Profile updated');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <span className="loading loading-spinner text-teal-600 dark:text-sage-300" />;

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="font-display text-xl font-semibold text-teal-900 dark:text-sage-100">My Profile</h1>
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-teal-900 dark:text-sage-100">Profile summary</p>
            <p className="text-xs text-teal-600/70 dark:text-sage-400 mt-0.5">Your rating and specialization keywords are shown to students.</p>
          </div>
          <div className="flex items-center gap-1.5 text-sm">
            <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
            <span className="font-semibold text-teal-900 dark:text-sage-100">
              {rating.averageRating > 0 ? rating.averageRating.toFixed(1) : 'No rating yet'}
            </span>
            {rating.ratingCount > 0 && (
              <span className="text-xs text-teal-600/70 dark:text-sage-300">({rating.ratingCount} {rating.ratingCount === 1 ? 'review' : 'reviews'})</span>
            )}
          </div>
        </div>
        <div className="mt-4">
          <p className="text-xs font-medium text-teal-700 dark:text-sage-300 mb-2">Specializes in</p>
          {form.specialization.length === 0 ? (
            <p className="text-xs text-teal-600/60 dark:text-sage-400">No specialization keywords selected yet.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {form.specialization.map((s) => (
                <span key={s} className="text-xs px-2.5 py-1 rounded-full bg-teal-600/10 dark:bg-sage-400/10 text-teal-700 dark:text-sage-200">{s}</span>
              ))}
            </div>
          )}
        </div>
      </Card>
      <Card>
        <form onSubmit={handleSave} className="space-y-4">
          <Input label="Qualification" placeholder="e.g. M.Phil Clinical Psychology" value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} />
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-teal-800 dark:text-sage-100/90">Specialization keywords</label>
            <div className="flex flex-wrap gap-2">
              {specializationOptions.map((keyword) => (
                <button
                  type="button"
                  key={keyword}
                  onClick={() => toggleArrayField('specialization', keyword)}
                  className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                    form.specialization.includes(keyword)
                      ? 'bg-teal-600 dark:bg-sage-400 text-white dark:text-ink-950 border-teal-600 dark:border-sage-400/60'
                      : 'border-teal-600/20 dark:border-white/10 text-teal-700 dark:text-sage-200'
                  }`}
                >
                  {keyword}
                </button>
              ))}
            </div>
            <p className="text-xs text-teal-600/60 dark:text-sage-400">
              Select topics you help with — e.g. anxiety, depression, exam stress.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label="Years of experience" type="number" min="0" value={form.yearsOfExperience} onChange={(e) => setForm({ ...form, yearsOfExperience: e.target.value })} />
            <Input label="Languages (comma separated)" placeholder="English, Hindi" value={form.languages} onChange={(e) => setForm({ ...form, languages: e.target.value })} />
          </div>
          <TextArea label="Bio" rows={3} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />

          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-teal-800 dark:text-sage-100/90">Consultation modes offered</label>
            <div className="flex gap-2">
              {MODES.map((m) => (
                <button type="button" key={m} onClick={() => toggleArrayField('consultationModes', m)}
                  className={`text-xs px-3 py-1.5 rounded-full border capitalize ${form.consultationModes.includes(m) ? 'bg-teal-600 dark:bg-sage-400 text-white dark:text-ink-950 border-teal-600 dark:border-sage-400/60' : 'border-teal-600/20 dark:border-white/10 text-teal-700 dark:text-sage-300'}`}>
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-teal-800 dark:text-sage-100/90">Working days</label>
            <div className="flex gap-2 flex-wrap">
              {DAYS.map((d) => (
                <button type="button" key={d} onClick={() => toggleArrayField('workingDays', d)}
                  className={`text-xs px-3 py-1.5 rounded-full border ${form.workingDays.includes(d) ? 'bg-teal-600 dark:bg-sage-400 text-white dark:text-ink-950 border-teal-600 dark:border-sage-400/60' : 'border-teal-600/20 dark:border-white/10 text-teal-700 dark:text-sage-300'}`}>
                  {d}
                </button>
              ))}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-teal-800 dark:text-sage-100/90">Start time</label>
              <input type="time" value={form.workingHours.start} onChange={(e) => setForm({ ...form, workingHours: { ...form.workingHours, start: e.target.value } })} className="focus-ring rounded-xl border border-teal-600/20 dark:border-white/10 bg-white dark:bg-ink-850 px-3 py-2 text-sm" />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-teal-800 dark:text-sage-100/90">End time</label>
              <input type="time" value={form.workingHours.end} onChange={(e) => setForm({ ...form, workingHours: { ...form.workingHours, end: e.target.value } })} className="focus-ring rounded-xl border border-teal-600/20 dark:border-white/10 bg-white dark:bg-ink-850 px-3 py-2 text-sm" />
            </div>
          </div>
          <p className="text-xs text-teal-600/60 dark:text-sage-400">Each session slot is 30 minutes.</p>

          <div className="grid sm:grid-cols-2 gap-4">
            <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            <Input label="Office location" value={form.officeLocation} onChange={(e) => setForm({ ...form, officeLocation: e.target.value })} />
          </div>
          <div className="grid sm:grid-cols-3 gap-4">
            <Input label="City" placeholder="e.g. Noida" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
            <Input label="State" placeholder="e.g. Uttar Pradesh" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} />
            <Input label="Pincode" placeholder="e.g. 201301" value={form.pincode} onChange={(e) => setForm({ ...form, pincode: e.target.value })} />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label="Latitude (for distance matching)" type="number" step="any" placeholder="e.g. 28.5355" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} />
            <Input label="Longitude (for distance matching)" type="number" step="any" placeholder="e.g. 77.3910" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={handleUseCurrentLocation} disabled={locating} className="btn btn-sm bg-white dark:bg-ink-900 border border-teal-600/20 dark:border-white/10 text-teal-700 dark:text-sage-100 rounded-xl gap-1.5">
              <MapPin className="w-4 h-4" /> {locating ? 'Locating…' : 'Use my current location'}
            </button>
            <p className="text-xs text-teal-600/60 dark:text-sage-400">
              {locating ? 'Detecting your city and coordinates…' : 'City/state are used for nearest matching; GPS coordinates give exact distance.'}
            </p>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label="Online meeting link" value={form.meetingLink} onChange={(e) => setForm({ ...form, meetingLink: e.target.value })} />
            <Input label="Consultation fee (₹, optional)" type="number" min="0" value={form.consultationFee} onChange={(e) => setForm({ ...form, consultationFee: e.target.value })} />
          </div>

          <button type="submit" disabled={saving} className="btn bg-teal-600 dark:bg-sage-400 hover:bg-teal-700 dark:hover:bg-sage-300 text-white dark:text-ink-950 border-none rounded-xl gap-2">
            {saving ? <span className="loading loading-spinner loading-sm" /> : <><Save className="w-4 h-4" /> Save profile</>}
          </button>
        </form>
      </Card>
    </div>
  );
};

export default CounselorProfile;