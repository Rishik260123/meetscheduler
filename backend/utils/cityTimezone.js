/**
 * City → Timezone using tz-lookup (offline database)
 * 
 * Architecture:
 *  Frontend browser calls Nominatim (no CORS issues, no rate limits for browser)
 *  → Gets lat/lon
 *  → Sends lat/lon to our backend
 *  Backend uses tz-lookup (offline npm package, instant)
 *  → Returns IANA timezone string
 * 
 * No API keys needed. Works for every coordinate on earth.
 * tz-lookup contains a built-in offline timezone database.
 */

const tzlookup = require('tz-lookup');

/**
 * Convert lat/lon → IANA timezone string
 * e.g. (29.8667, 77.8833) → "Asia/Kolkata"
 */
function timezoneFromCoords(lat, lon) {
  try {
    const tz = tzlookup(parseFloat(lat), parseFloat(lon));
    return tz || null;
  } catch (err) {
    console.error('tz-lookup error:', err.message);
    return null;
  }
}

/**
 * Fallback: local city map for bulk Excel import
 * (Used when Nominatim is not available during server-side processing)
 */
const FALLBACK_MAP = {
  // India
  'roorkee': 'Asia/Kolkata', 'mumbai': 'Asia/Kolkata', 'delhi': 'Asia/Kolkata',
  'new delhi': 'Asia/Kolkata', 'bangalore': 'Asia/Kolkata', 'bengaluru': 'Asia/Kolkata',
  'hyderabad': 'Asia/Kolkata', 'chennai': 'Asia/Kolkata', 'kolkata': 'Asia/Kolkata',
  'pune': 'Asia/Kolkata', 'ahmedabad': 'Asia/Kolkata', 'jaipur': 'Asia/Kolkata',
  'hamirpur': 'Asia/Kolkata', 'shimla': 'Asia/Kolkata', 'chandigarh': 'Asia/Kolkata',
  'lucknow': 'Asia/Kolkata', 'surat': 'Asia/Kolkata', 'indore': 'Asia/Kolkata',
  'nagpur': 'Asia/Kolkata', 'bhopal': 'Asia/Kolkata', 'patna': 'Asia/Kolkata',
  'agra': 'Asia/Kolkata', 'vadodara': 'Asia/Kolkata', 'kochi': 'Asia/Kolkata',
  // UK
  'london': 'Europe/London', 'manchester': 'Europe/London', 'birmingham': 'Europe/London',
  'edinburgh': 'Europe/London', 'glasgow': 'Europe/London', 'leeds': 'Europe/London',
  'bristol': 'Europe/London', 'sheffield': 'Europe/London',
  // USA
  'new york': 'America/New_York', 'los angeles': 'America/Los_Angeles',
  'chicago': 'America/Chicago', 'houston': 'America/Chicago', 'phoenix': 'America/Phoenix',
  'san francisco': 'America/Los_Angeles', 'seattle': 'America/Los_Angeles',
  'boston': 'America/New_York', 'miami': 'America/New_York', 'denver': 'America/Denver',
  'dallas': 'America/Chicago', 'atlanta': 'America/New_York', 'austin': 'America/Chicago',
  // Europe
  'paris': 'Europe/Paris', 'lyon': 'Europe/Paris', 'marseille': 'Europe/Paris',
  'berlin': 'Europe/Berlin', 'munich': 'Europe/Berlin', 'frankfurt': 'Europe/Berlin',
  'hamburg': 'Europe/Berlin', 'amsterdam': 'Europe/Amsterdam', 'rome': 'Europe/Rome',
  'milan': 'Europe/Rome', 'madrid': 'Europe/Madrid', 'barcelona': 'Europe/Madrid',
  'moscow': 'Europe/Moscow', 'istanbul': 'Europe/Istanbul', 'zurich': 'Europe/Zurich',
  'stockholm': 'Europe/Stockholm', 'oslo': 'Europe/Oslo', 'copenhagen': 'Europe/Copenhagen',
  'helsinki': 'Europe/Helsinki', 'warsaw': 'Europe/Warsaw', 'vienna': 'Europe/Vienna',
  'brussels': 'Europe/Brussels', 'athens': 'Europe/Athens', 'lisbon': 'Europe/Lisbon',
  'prague': 'Europe/Prague', 'budapest': 'Europe/Budapest', 'kyiv': 'Europe/Kiev',
  // Middle East
  'dubai': 'Asia/Dubai', 'abu dhabi': 'Asia/Dubai', 'riyadh': 'Asia/Riyadh',
  'doha': 'Asia/Qatar', 'kuwait city': 'Asia/Kuwait', 'tehran': 'Asia/Tehran',
  'tel aviv': 'Asia/Jerusalem',
  // Asia
  'karachi': 'Asia/Karachi', 'lahore': 'Asia/Karachi', 'islamabad': 'Asia/Karachi',
  'dhaka': 'Asia/Dhaka', 'kathmandu': 'Asia/Kathmandu', 'colombo': 'Asia/Colombo',
  'bangkok': 'Asia/Bangkok', 'singapore': 'Asia/Singapore',
  'kuala lumpur': 'Asia/Kuala_Lumpur', 'jakarta': 'Asia/Jakarta',
  'manila': 'Asia/Manila', 'beijing': 'Asia/Shanghai', 'shanghai': 'Asia/Shanghai',
  'hong kong': 'Asia/Hong_Kong', 'taipei': 'Asia/Taipei',
  'tokyo': 'Asia/Tokyo', 'osaka': 'Asia/Tokyo', 'seoul': 'Asia/Seoul',
  // Australia & NZ
  'sydney': 'Australia/Sydney', 'melbourne': 'Australia/Melbourne',
  'brisbane': 'Australia/Brisbane', 'perth': 'Australia/Perth',
  'adelaide': 'Australia/Adelaide', 'auckland': 'Pacific/Auckland',
  // Canada
  'toronto': 'America/Toronto', 'vancouver': 'America/Vancouver',
  'montreal': 'America/Toronto', 'calgary': 'America/Denver',
  // Africa
  'cairo': 'Africa/Cairo', 'lagos': 'Africa/Lagos', 'nairobi': 'Africa/Nairobi',
  'johannesburg': 'Africa/Johannesburg', 'cape town': 'Africa/Johannesburg',
  // South America
  'sao paulo': 'America/Sao_Paulo', 'rio de janeiro': 'America/Sao_Paulo',
  'mexico city': 'America/Mexico_City', 'buenos aires': 'America/Argentina/Buenos_Aires',
};

function detectTimezoneByCity(city) {
  if (!city) return null;
  const key = city.toLowerCase().trim();
  return FALLBACK_MAP[key] || null;
}

module.exports = { timezoneFromCoords, detectTimezoneByCity, FALLBACK_MAP };
