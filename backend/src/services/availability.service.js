const Appointment = require('../models/Appointment.model');
const { APPOINTMENT_STATUS } = require('../utils/constants');

const DAY_ABBR = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SESSION_DURATION_MINUTES = 30;

const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
const toHHMM = (mins) => {
  const h = String(Math.floor(mins / 60)).padStart(2, '0');
  const m = String(mins % 60).padStart(2, '0');
  return `${h}:${m}`;
};

const parseLocalDate = (value) => {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date;
};

const getWorkingDays = (profile) => (
  Array.isArray(profile.workingDays) && profile.workingDays.length > 0
    ? profile.workingDays
    : DAY_ABBR
);

const buildSlots = (profile) => {
  const startMin = toMinutes(profile.workingHours?.start || '09:00');
  const endMin = toMinutes(profile.workingHours?.end || '17:00');
  const slots = [];
  for (let t = startMin; t + SESSION_DURATION_MINUTES <= endMin; t += SESSION_DURATION_MINUTES) {
    slots.push(`${toHHMM(t)}-${toHHMM(t + SESSION_DURATION_MINUTES)}`);
  }
  return slots;
};

const getSlotStartDate = (date, timeSlot) => {
  const [startStr] = String(timeSlot).split('-');
  const [h, m] = startStr.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  const slotStart = new Date(date);
  slotStart.setHours(h, m, 0, 0);
  return slotStart;
};

const getDayBounds = (date) => {
  const dayStart = new Date(date);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(date);
  dayEnd.setHours(23, 59, 59, 999);
  return { dayStart, dayEnd };
};

const getAvailableSlots = async (counselor, dateStr) => {
  const profile = counselor.counselorProfile || {};
  const date = parseLocalDate(dateStr);
  if (!date) return { slots: [], reason: 'error' };

  const dayAbbr = DAY_ABBR[date.getDay()];
  if (!getWorkingDays(profile).includes(dayAbbr)) {
    return { slots: [], reason: 'not_working_day' };
  }

  const allSlots = buildSlots(profile);
  const { dayStart, dayEnd } = getDayBounds(date);

  const bookedAppointments = await Appointment.find({
    counselor: counselor._id,
    preferredDate: { $gte: dayStart, $lte: dayEnd },
    status: {
      $in: [APPOINTMENT_STATUS.PENDING, APPOINTMENT_STATUS.APPROVED, APPOINTMENT_STATUS.IN_SESSION],
    },
  }).select('timeSlot');

  const bookedSlots = new Set(bookedAppointments.map((a) => a.timeSlot));
  const now = Date.now();

  const slots = allSlots.map((slot) => {
    const slotStart = getSlotStartDate(date, slot);
    const past = !slotStart || slotStart.getTime() <= now;
    return {
      slot,
      past,
      available: !past && !bookedSlots.has(slot),
    };
  });

  return { slots, reason: null };
};

const validateBookingSlot = async (counselor, preferredDate, timeSlot, excludeAppointmentId = null) => {
  const profile = counselor.counselorProfile || {};
  const date = parseLocalDate(preferredDate);
  if (!date) return { ok: false, message: 'Invalid appointment date' };

  const dayAbbr = DAY_ABBR[date.getDay()];
  if (!getWorkingDays(profile).includes(dayAbbr)) {
    return { ok: false, message: 'Counselor is not available on that day' };
  }

  const allSlots = buildSlots(profile);
  if (!allSlots.includes(timeSlot)) {
    return { ok: false, message: 'Selected slot is not a valid 30-minute slot for this counselor' };
  }

  const slotStart = getSlotStartDate(date, timeSlot);
  if (!slotStart || slotStart.getTime() <= Date.now()) {
    return { ok: false, message: 'Cannot book a slot in the past — please choose a future slot' };
  }

  const { dayStart, dayEnd } = getDayBounds(date);
  const query = {
    counselor: counselor._id,
    timeSlot,
    preferredDate: { $gte: dayStart, $lte: dayEnd },
    status: {
      $in: [APPOINTMENT_STATUS.PENDING, APPOINTMENT_STATUS.APPROVED, APPOINTMENT_STATUS.IN_SESSION],
    },
  };
  if (excludeAppointmentId) query._id = { $ne: excludeAppointmentId };
  const clash = await Appointment.findOne(query);
  if (clash) {
    return { ok: false, message: 'That slot is already booked — please pick another' };
  }

  return { ok: true };
};

module.exports = { getAvailableSlots, validateBookingSlot, SESSION_DURATION_MINUTES };
