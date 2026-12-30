const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/reverse';
const BIGDATACLOUD_URL = 'https://api.bigdatacloud.net/data/reverse-geocode-client';
const REQUEST_TIMEOUT_MS = 7000;

const fetchJson = async (url, options = {}) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

const reverseGeocodeCoordinates = async (latitude, longitude) => {
  const params = new URLSearchParams({
    format: 'jsonv2',
    lat: String(latitude),
    lon: String(longitude),
    addressdetails: '1',
    zoom: '14',
    'accept-language': 'en',
  });
  const fallbackParams = new URLSearchParams({
    latitude: String(latitude),
    longitude: String(longitude),
    localityLanguage: 'en',
  });
  const [nominatim, fallback] = await Promise.all([
    fetchJson(`${NOMINATIM_URL}?${params.toString()}`, {
      headers: {
        'User-Agent': 'MindMitra/1.0 (support@mindmitra.app)',
        Accept: 'application/json',
      },
    }),
    fetchJson(`${BIGDATACLOUD_URL}?${fallbackParams.toString()}`, {
      headers: { Accept: 'application/json' },
    }),
  ]);

  const address = nominatim?.address || {};
  const fallbackCity = fallback?.city || fallback?.locality || '';
  const fallbackState = fallback?.principalSubdivision || '';
  const fallbackPincode = fallback?.postcode || '';

  if (nominatim) {
    // OSM occasionally tags POIs (hostels, colleges, etc.) as villages, so prefer the
    // BigDataCloud city/locality over Nominatim's village/suburb when available.
    const city = address.city || address.town || address.municipality || fallbackCity
      || address.village || address.state_district || address.county || address.suburb || '';
    const state = address.state || fallbackState;
    if (city || state) {
      return {
        city,
        state,
        pincode: address.postcode || fallbackPincode,
        displayName: city && state ? `${city}, ${state}` : (nominatim.display_name || city),
      };
    }
  }

  if (fallbackCity || fallbackState) {
    return {
      city: fallbackCity || fallbackState,
      state: fallbackState,
      pincode: fallbackPincode,
      displayName: fallbackCity && fallbackState ? `${fallbackCity}, ${fallbackState}` : fallbackCity,
    };
  }

  return null;
};

module.exports = { reverseGeocodeCoordinates };
