import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { CreditCard, Smartphone, Landmark, ShieldCheck, ArrowLeft } from 'lucide-react';
import { appointmentApi } from '../../services/appointment.api';
import Card from '../../components/shared/Card';
import Input from '../../components/forms/Input';

const PENDING_KEY = 'mindmitra_pending_payment';

const METHODS = [
  { id: 'upi', label: 'UPI', icon: Smartphone },
  { id: 'card', label: 'Card', icon: CreditCard },
  { id: 'netbanking', label: 'Net Banking', icon: Landmark },
];

const PaymentPage = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [pending] = useState(() => {
    if (location.state?.booking) return location.state;
    try {
      const saved = sessionStorage.getItem(PENDING_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [method, setMethod] = useState('upi');
  const [upiId, setUpiId] = useState('');
  const [card, setCard] = useState({ number: '', name: '', expiry: '', cvv: '' });
  const [bank, setBank] = useState('');
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    if (!pending) {
      sessionStorage.removeItem(PENDING_KEY);
    }
  }, [pending]);

  if (!pending) {
    return (
      <div className="max-w-2xl mx-auto space-y-4">
        <Card>
          <p className="text-sm text-teal-800 dark:text-sage-200">No pending payment found.</p>
          <Link to="/dashboard/student/appointments" className="inline-flex items-center gap-1.5 text-sm text-teal-600 dark:text-sage-300 hover:underline mt-3">
            <ArrowLeft className="w-4 h-4" /> Back to appointments
          </Link>
        </Card>
      </div>
    );
  }

  const { booking, fee, counselorName, counselorSpecialization = [], rescheduleId } = pending;
  const dateLabel = booking?.preferredDate
    ? new Date(booking.preferredDate).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
    : '—';

  const validate = () => {
    if (method === 'upi' && !/^[\w.-]+@[\w.-]+$/.test(upiId.trim())) {
      toast.error('Enter a valid UPI ID (e.g. name@bank)');
      return false;
    }
    if (method === 'card') {
      const digits = card.number.replace(/\s/g, '');
      if (!/^\d{16}$/.test(digits)) {
        toast.error('Enter a valid 16-digit card number');
        return false;
      }
      if (!card.name.trim()) {
        toast.error('Enter the name on the card');
        return false;
      }
      if (!/^\d{2}\/\d{2}$/.test(card.expiry.trim())) {
        toast.error('Enter expiry as MM/YY');
        return false;
      }
      if (!/^\d{3,4}$/.test(card.cvv.trim())) {
        toast.error('Enter a valid CVV');
        return false;
      }
    }
    if (method === 'netbanking' && !bank) {
      toast.error('Select your bank');
      return false;
    }
    return true;
  };

  const handlePay = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setPaying(true);
    try {
      const payload = { ...booking, paid: true, paymentMethod: method };
      if (rescheduleId) {
        await appointmentApi.reschedule(rescheduleId, payload);
        toast.success('Payment successful — appointment rescheduled');
      } else {
        await appointmentApi.create(payload);
        toast.success('Payment successful — appointment requested');
      }
      sessionStorage.removeItem(PENDING_KEY);
      navigate('/dashboard/student/appointments', { replace: true });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Payment failed. Please try again.');
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center gap-2">
        <Link to="/dashboard/student/appointments" className="focus-ring p-1.5 rounded-xl hover:bg-teal-600/10 dark:hover:bg-white/[0.06]" aria-label="Back to appointments">
          <ArrowLeft className="w-5 h-5 text-teal-700 dark:text-sage-100" />
        </Link>
        <h1 className="font-display text-xl font-semibold text-teal-900 dark:text-sage-100">Complete payment</h1>
      </div>

      <Card>
        <h2 className="font-display font-semibold text-teal-900 dark:text-sage-100 mb-3">Booking summary</h2>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-teal-600/80 dark:text-sage-300">Counselor</dt>
            <dd className="font-medium text-teal-900 dark:text-sage-100 text-right">{counselorName}</dd>
          </div>
          {counselorSpecialization.length > 0 && (
            <div className="flex justify-between gap-4">
              <dt className="text-teal-600/80 dark:text-sage-300">Specialization</dt>
              <dd className="text-right text-teal-800 dark:text-sage-200">{counselorSpecialization.slice(0, 3).join(', ')}</dd>
            </div>
          )}
          <div className="flex justify-between gap-4">
            <dt className="text-teal-600/80 dark:text-sage-300">Date</dt>
            <dd className="text-teal-800 dark:text-sage-200">{dateLabel}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-teal-600/80 dark:text-sage-300">Time slot</dt>
            <dd className="text-teal-800 dark:text-sage-200">{booking?.timeSlot || '—'}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-teal-600/80 dark:text-sage-300">Mode</dt>
            <dd className="capitalize text-teal-800 dark:text-sage-200">{booking?.consultationMode || '—'}</dd>
          </div>
          <div className="flex justify-between gap-4 border-t border-teal-600/10 dark:border-white/[0.06] pt-2 mt-2">
            <dt className="font-medium text-teal-900 dark:text-sage-100">Consultation fee</dt>
            <dd className="font-semibold text-teal-900 dark:text-sage-100">₹{fee}</dd>
          </div>
        </dl>
      </Card>

      <Card>
        <form onSubmit={handlePay} className="space-y-4">
          <div>
            <p className="text-sm font-medium text-teal-800 dark:text-sage-100/90 mb-2">Payment method</p>
            <div className="grid grid-cols-3 gap-2">
              {METHODS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMethod(id)}
                  className={`flex flex-col items-center gap-1.5 rounded-xl border px-3 py-3 text-xs font-medium transition-colors ${
                    method === id
                      ? 'bg-teal-600 dark:bg-sage-400 text-white dark:text-ink-950 border-teal-600 dark:border-sage-400/60'
                      : 'border-teal-600/20 dark:border-white/10 text-teal-700 dark:text-sage-200 hover:bg-teal-600/5 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {method === 'upi' && (
            <Input
              label="UPI ID"
              placeholder="e.g. yourname@upi"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
            />
          )}

          {method === 'card' && (
            <div className="space-y-4">
              <Input
                label="Card number"
                inputMode="numeric"
                maxLength={19}
                placeholder="1234 5678 9012 3456"
                value={card.number}
                onChange={(e) => setCard({ ...card, number: e.target.value })}
              />
              <Input
                label="Name on card"
                placeholder="Full name"
                value={card.name}
                onChange={(e) => setCard({ ...card, name: e.target.value })}
              />
              <div className="grid grid-cols-2 gap-4">
                <Input
                  label="Expiry (MM/YY)"
                  placeholder="MM/YY"
                  maxLength={5}
                  value={card.expiry}
                  onChange={(e) => setCard({ ...card, expiry: e.target.value })}
                />
                <Input
                  label="CVV"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="•••"
                  value={card.cvv}
                  onChange={(e) => setCard({ ...card, cvv: e.target.value })}
                />
              </div>
            </div>
          )}

          {method === 'netbanking' && (
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium text-teal-800 dark:text-sage-100/90">Select bank</label>
              <select
                value={bank}
                onChange={(e) => setBank(e.target.value)}
                className="focus-ring w-full rounded-xl border border-teal-600/20 dark:border-white/10 bg-white dark:bg-ink-900 px-4 py-2.5 text-sm text-teal-900 dark:text-sage-100"
              >
                <option value="">Choose your bank</option>
                <option value="State Bank of India">State Bank of India</option>
                <option value="HDFC Bank">HDFC Bank</option>
                <option value="ICICI Bank">ICICI Bank</option>
                <option value="Axis Bank">Axis Bank</option>
                <option value="Punjab National Bank">Punjab National Bank</option>
                <option value="Bank of Baroda">Bank of Baroda</option>
                <option value="Kotak Mahindra Bank">Kotak Mahindra Bank</option>
              </select>
            </div>
          )}

          <div className="flex items-start gap-2 text-xs text-teal-600/70 dark:text-sage-400">
            <ShieldCheck className="w-4 h-4 flex-shrink-0" />
            <p>This is a demo payment flow; no real money is charged. Your appointment is confirmed only after payment.</p>
          </div>

          <button
            type="submit"
            disabled={paying}
            className="btn w-full bg-teal-600 dark:bg-sage-400 hover:bg-teal-700 dark:hover:bg-sage-300 text-white dark:text-ink-950 border-none rounded-xl gap-2"
          >
            {paying ? <span className="loading loading-spinner loading-sm" /> : `Pay ₹${fee} & confirm`}
          </button>
        </form>
      </Card>
    </div>
  );
};

export default PaymentPage;
