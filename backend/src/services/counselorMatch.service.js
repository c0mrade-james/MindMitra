const env = require('../config/env');
const User = require('../models/User.model');
const Appointment = require('../models/Appointment.model');
const ChatHistory = require('../models/ChatHistory.model');
const MoodTracking = require('../models/MoodTracking.model');
const PHQ9Assessment = require('../models/PHQ9Assessment.model');
const GAD7Assessment = require('../models/GAD7Assessment.model');
const { detectEmergency, PHQ9_SEVERITY, GAD7_SEVERITY } = require('../utils/constants');

const CONCERN_RULES = [
  {
    tag: 'anxiety',
    label: 'Anxiety & panic',
    keywords: ['anxiety', 'anxious', 'panic', 'panic attack', 'nervous', 'worried', 'worry', 'overthinking', 'racing thoughts', 'restless', 'fear', 'phobia'],
  },
  {
    tag: 'stress',
    label: 'Stress & burnout',
    keywords: ['stress', 'stressed', 'stressful', 'burnout', 'burnt out', 'exhausted', 'overwhelmed', 'pressure', 'workload'],
  },
  {
    tag: 'academic',
    label: 'Exam & academic stress',
    keywords: ['exam', 'exams', 'study', 'studies', 'studying', 'academic', 'results', 'marks', 'grades', 'semester', 'syllabus', 'assignment', 'attendance', 'backlog'],
  },
  {
    tag: 'depression',
    label: 'Low mood & depression',
    keywords: ['depressed', 'depression', 'sad', 'sadness', 'hopeless', 'hopelessness', 'empty', 'unmotivated', 'numb', 'worthless', 'crying', 'cry', 'loss of interest'],
  },
  {
    tag: 'sleep',
    label: 'Sleep difficulties',
    keywords: ['sleep', 'insomnia', 'sleepless', 'cannot sleep', "can't sleep", 'cant sleep', 'nightmare', 'nightmares', 'fatigue', 'tired'],
  },
  {
    tag: 'relationships',
    label: 'Relationships & family',
    keywords: ['relationship', 'relationships', 'breakup', 'break up', 'girlfriend', 'boyfriend', 'family', 'parents', 'friendship', 'lonely', 'loneliness', 'marriage', 'arguing', 'conflict'],
  },
  {
    tag: 'trauma',
    label: 'Trauma & grief',
    keywords: ['trauma', 'ptsd', 'abuse', 'abused', 'harassment', 'grief', 'loss', 'passed away', 'death', 'accident', 'bullying'],
  },
  {
    tag: 'selfesteem',
    label: 'Self-esteem & confidence',
    keywords: ['confidence', 'self esteem', 'self-esteem', 'insecure', 'not good enough', 'comparison', 'comparing myself', 'self doubt', 'self-doubt'],
  },
  {
    tag: 'anger',
    label: 'Anger & emotional regulation',
    keywords: ['angry', 'anger', 'rage', 'irritable', 'frustrated', 'frustration', 'mood swings'],
  },
  {
    tag: 'career',
    label: 'Career & future',
    keywords: ['career', 'job', 'placement', 'placements', 'future', 'interview', 'internship'],
  },
  {
    tag: 'addiction',
    label: 'Addiction & substance use',
    keywords: ['addiction', 'addicted', 'substance', 'alcohol', 'alcoholic', 'drugs', 'smoking', 'vaping'],
  },
  {
    tag: 'crisis',
    label: 'Crisis & safety support',
    keywords: ['suicide', 'suicidal', 'kill myself', 'want to die', 'end my life', 'self harm', 'self-harm', 'hurt myself', 'no reason to live', 'better off dead', 'breakdown', 'crisis'],
  },
];

const RULE_BY_TAG = {};
CONCERN_RULES.forEach((rule) => { RULE_BY_TAG[rule.tag] = rule; });

const STRONG_DISTRESS_KEYWORDS = [
  'suicidal', 'suicide', 'kill myself', 'want to die', 'end my life', 'self harm', 'self-harm',
  'hurt myself', 'hopeless', 'worthless', 'no reason to live', 'better off dead', 'cannot cope',
  "can't cope", 'cant cope', 'breakdown', 'panic attack', 'severe anxiety', 'severely depressed',
  'trauma', 'abused', 'grief',
];

const COUNSELOR_INTENT_KEYWORDS = [
  'counselor', 'counsellor', 'therapist', 'therapy', 'book appointment', 'book a session',
  'professional help', 'talk to someone', 'see a professional',
];

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const containsTerm = (text, term) => {
  if (!text || !term) return false;
  return new RegExp(`(^|[^a-z0-9])${escapeRegex(term.toLowerCase())}([^a-z0-9]|$)`, 'i').test(text);
};

const toCoordinate = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

const normalizeText = (value = '') => String(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const addConcern = (list, tag, label, source) => {
  if (!tag || list.some((c) => c.tag === tag)) return;
  list.push({ tag, label: label || RULE_BY_TAG[tag]?.label || tag, source });
};

const detectConcerns = (text = '') => {
  const lower = String(text || '').toLowerCase();
  const found = [];
  for (const rule of CONCERN_RULES) {
    if (rule.keywords.some((keyword) => containsTerm(lower, keyword))) {
      addConcern(found, rule.tag, rule.label, 'conversation');
    }
  }
  if (detectEmergency(lower)) addConcern(found, 'crisis', RULE_BY_TAG.crisis.label, 'conversation');
  return found;
};

const collectConcerns = ({ message = '', history = [], mood, latestPHQ9, latestGAD7 }) => {
  const recentUserMessages = history
    .filter((m) => m.role === 'user')
    .slice(-8)
    .map((m) => m.content)
    .filter(Boolean);

  const conversationText = [message, ...recentUserMessages].filter(Boolean).join('. ');
  const concerns = detectConcerns(conversationText);

  const moodDate = mood ? new Date(mood.date || mood.createdAt) : null;
  const moodIsRecent = moodDate && Number.isFinite(moodDate.getTime()) && Date.now() - moodDate.getTime() <= 14 * 24 * 60 * 60 * 1000;
  if (mood && moodIsRecent && (mood.moodLabel === 'very_sad' || mood.moodLabel === 'sad' || mood.moodScore <= 2)) {
    addConcern(concerns, 'depression', RULE_BY_TAG.depression.label, 'mood');
  }

  const phqIsRecent = latestPHQ9 && Date.now() - new Date(latestPHQ9.takenAt).getTime() <= 120 * 24 * 60 * 60 * 1000;
  if (phqIsRecent) {
    const severe = latestPHQ9.severity === PHQ9_SEVERITY.MODERATE
      || latestPHQ9.severity === PHQ9_SEVERITY.MODERATELY_SEVERE
      || latestPHQ9.severity === PHQ9_SEVERITY.SEVERE
      || latestPHQ9.answers?.[8] > 0;
    if (severe) addConcern(concerns, 'depression', RULE_BY_TAG.depression.label, 'assessment');
  }

  const gadIsRecent = latestGAD7 && Date.now() - new Date(latestGAD7.takenAt).getTime() <= 120 * 24 * 60 * 60 * 1000;
  if (gadIsRecent && (latestGAD7.severity === GAD7_SEVERITY.MODERATE || latestGAD7.severity === GAD7_SEVERITY.SEVERE)) {
    addConcern(concerns, 'anxiety', RULE_BY_TAG.anxiety.label, 'assessment');
  }

  return concerns;
};

const computeShouldRecommend = ({ message = '', history = [], concerns = [], mood, latestPHQ9, latestGAD7 }) => {
  if (!message) return false;

  const recentUserMessages = history
    .filter((m) => m.role === 'user')
    .slice(-4)
    .map((m) => m.content)
    .filter(Boolean);
  const combinedText = [message, ...recentUserMessages].join('. ').toLowerCase();

  const emergency = detectEmergency(message);
  const strongDistress = STRONG_DISTRESS_KEYWORDS.some((keyword) => containsTerm(combinedText, keyword));
  const explicitIntent = COUNSELOR_INTENT_KEYWORDS.some((keyword) => containsTerm(combinedText, keyword));

  const severeAssessment =
    (latestPHQ9 && [PHQ9_SEVERITY.MODERATELY_SEVERE, PHQ9_SEVERITY.SEVERE].includes(latestPHQ9.severity))
    || (latestGAD7 && latestGAD7.severity === GAD7_SEVERITY.SEVERE)
    || (mood && mood.moodLabel === 'very_sad' && Date.now() - new Date(mood.date || mood.createdAt).getTime() <= 3 * 24 * 60 * 60 * 1000);

  const userTurns = history.filter((m) => m.role === 'user').length + 1;

  return emergency || strongDistress || explicitIntent || severeAssessment || (concerns.length > 0 && userTurns >= 2);
};

const resolveStudentLocation = (user, overrides = {}) => {
  const saved = user?.location || {};
  const latitude = toCoordinate(overrides.latitude ?? saved.latitude);
  const longitude = toCoordinate(overrides.longitude ?? saved.longitude);
  return {
    city: String(overrides.city ?? saved.city ?? '').trim(),
    state: String(saved.state ?? '').trim(),
    pincode: String(saved.pincode ?? '').trim(),
    college: String(user?.college ?? '').trim(),
    latitude,
    longitude,
  };
};

const haversineKm = (lat1, lng1, lat2, lng2) => {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const computeProximity = (counselorProfile = {}, studentLocation = {}, counselorCollege = '') => {
  const profile = counselorProfile || {};
  const counselorLat = toCoordinate(profile.latitude);
  const counselorLng = toCoordinate(profile.longitude);

  const studentCity = normalizeText(studentLocation.city);
  const studentState = normalizeText(studentLocation.state);
  const studentPincode = normalizeText(studentLocation.pincode);
  const studentCollege = normalizeText(studentLocation.college);

  const counselorCities = [profile.city, profile.officeLocation].map(normalizeText).filter(Boolean);
  const counselorState = normalizeText(profile.state);
  const counselorPincode = normalizeText(profile.pincode);
  const counselorColleges = [counselorCollege, profile.officeLocation].map(normalizeText).filter(Boolean);

  const sameCity = Boolean(studentCity && counselorCities.some((city) => city === studentCity || city.includes(studentCity) || studentCity.includes(city)));
  const sameCollege = Boolean(studentCollege && counselorColleges.some((college) => college.includes(studentCollege) || studentCollege.includes(college)));
  const sameState = Boolean(studentState && counselorState && counselorState === studentState);
  const samePincode = Boolean(studentPincode && counselorPincode && counselorPincode === studentPincode);

  if (studentLocation.latitude != null && studentLocation.longitude != null && counselorLat != null && counselorLng != null) {
    const rawDistance = haversineKm(studentLocation.latitude, studentLocation.longitude, counselorLat, counselorLng);
    const distanceKm = Math.round(rawDistance * 10) / 10;
    let proximityScore;
    if (rawDistance <= 5) proximityScore = 40;
    else if (rawDistance <= 15) proximityScore = 35;
    else if (rawDistance <= 30) proximityScore = 28;
    else if (rawDistance <= 60) proximityScore = 20;
    else if (rawDistance <= 150) proximityScore = 10;
    else if (rawDistance <= 300) proximityScore = 5;
    else proximityScore = 0;

    return {
      distanceKm,
      proximityScore,
      sameCity,
      sameCollege,
      locationText: `${distanceKm} km away`,
      studentLocationKnown: true,
    };
  }

  let proximityScore = 0;
  let locationText = null;
  if (sameCollege) {
    proximityScore = 34;
    locationText = 'Same college';
  } else if (samePincode || sameCity) {
    proximityScore = 30;
    locationText = 'In your city';
  } else if (sameState) {
    proximityScore = 15;
    locationText = 'In your state';
  }

  return {
    distanceKm: null,
    proximityScore,
    sameCity: sameCity || samePincode,
    sameCollege,
    locationText,
    studentLocationKnown: Boolean(studentCity || studentState || studentPincode || studentLocation.college || studentLocation.latitude != null),
  };
};

const matchSpecialty = (counselor, concerns) => {
  const profile = counselor.counselorProfile || {};
  const specializationText = (profile.specialization || []).join(', ').toLowerCase();
  const bioText = [profile.bio, profile.qualification].filter(Boolean).join(' ').toLowerCase();

  let specialtyScore = 0;
  const matched = [];

  for (const concern of concerns) {
    const rule = RULE_BY_TAG[concern.tag];
    const terms = rule ? [concern.tag, ...rule.keywords] : [concern.tag];
    const matchedInSpecialization = terms.some((term) => containsTerm(specializationText, term));
    const matchedInBio = !matchedInSpecialization && terms.some((term) => containsTerm(bioText, term));

    if (matchedInSpecialization) {
      specialtyScore += 30;
      matched.push({ ...concern, inSpecialization: true });
    } else if (matchedInBio) {
      specialtyScore += 12;
      matched.push({ ...concern, inSpecialization: false });
    }
  }

  return {
    specialtyScore: Math.min(60, specialtyScore),
    matchedConcerns: matched,
  };
};

const scoreCounselor = (counselor, concerns, studentLocation, ratingInfo, assignedCounselorId) => {
  const profile = counselor.counselorProfile || {};
  const proximity = computeProximity(profile, studentLocation, counselor.college);
  const specialty = matchSpecialty(counselor, concerns);

  const averageRating = ratingInfo ? Number(ratingInfo.avgRating.toFixed(2)) : 0;
  const ratingCount = ratingInfo ? ratingInfo.ratingCount : 0;
  const ratingScore = averageRating > 0 ? Math.min(5, averageRating) : 0;
  const experienceScore = Math.min(Number(profile.yearsOfExperience) || 0, 15) / 15 * 3;

  const modes = profile.consultationModes || [];
  const assigned = assignedCounselorId && String(counselor._id) === String(assignedCounselorId);
  const assignedBonus = assigned ? 15 : 0;
  const farWithoutOnlinePenalty = proximity.distanceKm != null && proximity.distanceKm > 50 && modes.length > 0 && !modes.includes('online') ? 15 : 0;

  const score = specialty.specialtyScore + proximity.proximityScore + ratingScore + experienceScore + assignedBonus - farWithoutOnlinePenalty;

  const reasons = [];
  specialty.matchedConcerns.slice(0, 2).forEach((concern) => {
    reasons.push(concern.inSpecialization ? `Specializes in ${concern.label}` : `Experienced with ${concern.label}`);
  });
  if (assigned) reasons.push('Your current counselor');
  if (proximity.locationText) reasons.push(proximity.locationText);
  if (modes.includes('online')) reasons.push('Online sessions available');
  if (modes.includes('offline') && proximity.proximityScore >= 28) reasons.push('In-person support nearby');
  if (!reasons.length) {
    reasons.push(modes.length ? `Offers ${modes.join(', ')} sessions` : 'Available counselor');
  }

  const specialization = Array.isArray(profile.specialization) ? profile.specialization : [];
  const city = profile.city || '';
  const state = profile.state || '';

  return {
    _id: counselor._id,
    name: counselor.name,
    qualification: profile.qualification || '',
    specialization,
    bio: (profile.bio || '').slice(0, 240),
    yearsOfExperience: Number(profile.yearsOfExperience) || 0,
    languages: profile.languages || [],
    consultationModes: modes,
    consultationFee: Number(profile.consultationFee) || 0,
    officeLocation: profile.officeLocation || '',
    city,
    state,
    college: counselor.college || '',
    averageRating,
    ratingCount,
    distanceKm: proximity.distanceKm,
    sameCity: proximity.sameCity,
    locationText: proximity.locationText,
    matchedConcerns: specialty.matchedConcerns.map((c) => c.label),
    matchedConcernCount: specialty.matchedConcerns.length,
    matchReasons: reasons.slice(0, 4),
    matchScore: Math.round(score * 10) / 10,
    bookingLink: `${env.clientUrl}/dashboard/student/appointments?counselor=${counselor._id}`,
  };
};

const getRecommendedCounselors = async (user, options = {}) => {
  const { message = '', history, latitude, longitude, city, limit = 3 } = options;

  let chatMessages = history;
  if (!chatMessages) {
    const latestChat = await ChatHistory.findOne({ user: user._id })
      .sort({ updatedAt: -1 })
      .select('messages')
      .lean();
    chatMessages = latestChat?.messages || [];
  }

  const [latestMood, latestPHQ9, latestGAD7, counselors] = await Promise.all([
    MoodTracking.findOne({ user: user._id }).sort({ date: -1 }).lean(),
    PHQ9Assessment.findOne({ user: user._id }).sort({ takenAt: -1 }).lean(),
    GAD7Assessment.findOne({ user: user._id }).sort({ takenAt: -1 }).lean(),
    User.find({ role: 'counselor', isActive: true, isBanned: false })
      .select('name email college counselorProfile')
      .lean(),
  ]);

  const concerns = collectConcerns({
    message,
    history: chatMessages,
    mood: latestMood,
    latestPHQ9,
    latestGAD7,
  });

  const shouldRecommend = computeShouldRecommend({
    message,
    history: chatMessages,
    concerns,
    mood: latestMood,
    latestPHQ9,
    latestGAD7,
  });

  const studentLocation = resolveStudentLocation(user, { latitude, longitude, city });

  const counselorIds = counselors.map((c) => c._id);
  let ratingMap = {};
  if (counselorIds.length) {
    const ratings = await Appointment.aggregate([
      { $match: { counselor: { $in: counselorIds }, rating: { $exists: true } } },
      { $group: { _id: '$counselor', avgRating: { $avg: '$rating' }, ratingCount: { $sum: 1 } } },
    ]);
    ratingMap = {};
    ratings.forEach((r) => { ratingMap[String(r._id)] = r; });
  }

  const scored = counselors.map((counselor) => scoreCounselor(
    counselor,
    concerns,
    studentLocation,
    ratingMap[String(counselor._id)],
    user.assignedCounselor
  ));

  scored.sort((a, b) => {
    if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
    if (a.distanceKm != null && b.distanceKm != null && a.distanceKm !== b.distanceKm) return a.distanceKm - b.distanceKm;
    if (b.averageRating !== a.averageRating) return b.averageRating - a.averageRating;
    return b.yearsOfExperience - a.yearsOfExperience;
  });

  const top = scored.slice(0, limit).map((counselor, index) => {
    let matchLabel = 'Available counselor';
    if (counselor.matchedConcernCount > 0) {
      matchLabel = index === 0 ? 'Best match' : 'Strong match';
    } else if (counselor.distanceKm != null || counselor.sameCity || counselor.locationText) {
      matchLabel = 'Nearest available';
    }
    return { ...counselor, matchLabel };
  });

  return {
    concerns: concerns.map(({ tag, label, source }) => ({ tag, label, source })),
    counselors: top,
    shouldRecommend,
    locationSet: Boolean(studentLocation.city || studentLocation.state || studentLocation.pincode || studentLocation.college || studentLocation.latitude != null),
    studentLocation: {
      city: studentLocation.city,
      state: studentLocation.state,
      college: studentLocation.college,
      hasCoordinates: studentLocation.latitude != null && studentLocation.longitude != null,
    },
  };
};

const buildCounselorContext = ({ concerns = [], counselors = [], locationSet = true }) => {
  if (!counselors.length) return '';

  const lines = [];
  lines.push('VERIFIED COUNSELOR MATCHES FOR THE STUDENT\'S CURRENT STATE OF MIND');
  if (concerns.length) lines.push(`Detected concerns: ${concerns.map((c) => c.label).join(', ')}`);
  if (!locationSet) lines.push('Student location is not set; distance is unknown. Do not invent distances.');
  lines.push('Ranked candidates from the MindMitra directory (use ONLY these when recommending a counselor):');

  counselors.forEach((counselor, index) => {
    const details = [
      `${index + 1}. ${counselor.name}`,
      counselor.qualification ? `Qualification: ${counselor.qualification}` : null,
      counselor.specialization?.length ? `Specializations: ${counselor.specialization.join(', ')}` : null,
      counselor.locationText ? `Location: ${counselor.officeLocation || counselor.city || counselor.college || 'listed'} (${counselor.locationText})` : null,
      counselor.consultationModes?.length ? `Modes: ${counselor.consultationModes.join(', ')}` : null,
      counselor.averageRating > 0 ? `Rating: ${counselor.averageRating}/5 (${counselor.ratingCount})` : null,
      counselor.matchReasons?.length ? `Why matched: ${counselor.matchReasons.join('; ')}` : null,
      `Booking link: ${counselor.bookingLink}`,
    ].filter(Boolean);
    lines.push(details.join(' | '));
  });

  lines.push(
    'Instructions: The student\'s current state of mind suggests they would benefit from speaking with a counselor. '
    + 'Say clearly that these are the best matches for their current needs, suggest the top 1-2 counselors only from the list above, '
    + 'briefly explain why each fits (specialization and distance/mode), and include each booking link in markdown. '
    + 'If the student needs in-person support, highlight the nearest option; if online is easier, mention online availability. '
    + 'Never invent counselors or distances outside this list.'
  );

  return lines.join('\n');
};

module.exports = {
  getRecommendedCounselors,
  buildCounselorContext,
  resolveStudentLocation,
  computeProximity,
  detectConcerns,
  collectConcerns,
};
