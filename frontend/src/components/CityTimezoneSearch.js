import { useState, useEffect, useRef } from 'react';
import { bulkAPI } from '../utils/api';
import { TZ_NAMES, TZ_GROUPS } from '../utils/timezones';

/**
 * CityTimezoneSearch
 * 
 * Flow:
 *  1. User types city + country
 *  2. Frontend calls Nominatim (OpenStreetMap, free, no API key)
 *     → Gets lat/lon + display name
 *  3. Frontend sends lat/lon to our backend
 *     → Backend uses tz-lookup (offline) → returns IANA timezone
 *  4. Shows live clock in detected timezone for validation
 * 
 * Covers every city on earth. No API keys needed.
 */

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';

export default function CityTimezoneSearch({ value, onChange, label = 'Timezone' }) {
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [mode, setMode] = useState('search'); // 'search' | 'manual'
  const [selectedTz, setSelectedTz] = useState(value || 'Asia/Kolkata');
  const [liveTime, setLiveTime] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const debounceRef = useRef();
  const dropdownRef = useRef();

  // Live clock — updates every second for selected timezone
  useEffect(() => {
    const tick = () => {
      if (!selectedTz) return;
      try {
        setLiveTime(new Intl.DateTimeFormat('en-US', {
          timeZone: selectedTz,
          hour: '2-digit', minute: '2-digit', second: '2-digit',
          hour12: false, weekday: 'long', month: 'long', day: 'numeric',
        }).format(new Date()));
      } catch {}
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [selectedTz]);

  // Auto-detect user's timezone on first load
  useEffect(() => {
    if (!value) {
      try {
        const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (detected) {
          setSelectedTz(detected);
          onChange(detected);
        }
      } catch {}
    }
  }, []); // eslint-disable-line

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Debounced search — calls Nominatim when user stops typing
  useEffect(() => {
    clearTimeout(debounceRef.current);
    if (!city.trim() || city.trim().length < 2) {
      setResults([]);
      setSearchError('');
      setShowDropdown(false);
      return;
    }

    debounceRef.current = setTimeout(() => {
      doSearch(city.trim(), country.trim());
    }, 600);

    return () => clearTimeout(debounceRef.current);
  }, [city, country]); // eslint-disable-line

  const doSearch = async (cityVal, countryVal) => {
    setSearching(true);
    setSearchError('');
    setResults([]);

    try {
      // Step 1: Call Nominatim directly from browser (no CORS issues)
      const params = new URLSearchParams({
        format: 'json',
        limit: '5',
        addressdetails: '1',
        'accept-language': 'en',
      });

      if (countryVal) {
        // Structured query when country provided — more accurate
        params.set('city', cityVal);
        params.set('country', countryVal);
      } else {
        // Free-text search
        params.set('q', cityVal);
        params.set('featuretype', 'city');
      }

      const url = `${NOMINATIM_URL}?${params.toString()}`;
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'MeetSync-App/2.0 (meeting scheduler)',
          'Accept': 'application/json',
          'Accept-Language': 'en',
        }
      });

      if (!response.ok) throw new Error(`Nominatim returned ${response.status}`);
      const nominatimResults = await response.json();

      if (!nominatimResults || nominatimResults.length === 0) {
        setSearchError(`No results found for "${cityVal}"${countryVal ? ` in ${countryVal}` : ''}. Try a different spelling or select manually.`);
        setShowDropdown(false);
        return;
      }

      // Step 2: For each result, call our backend with lat/lon → get timezone
      const seen = new Set();
      const matched = [];

      for (const r of nominatimResults) {
        const lat = parseFloat(r.lat);
        const lon = parseFloat(r.lon);
        if (isNaN(lat) || isNaN(lon)) continue;

        try {
          const tzRes = await bulkAPI.timezoneFromCoords(lat, lon);
          const tz = tzRes.data.tz;
          if (!tz || seen.has(tz)) continue;
          seen.add(tz);

          // Build human-readable label from Nominatim address
          const addr = r.address || {};
          const cityName = addr.city || addr.town || addr.village || addr.county || addr.municipality || cityVal;
          const state = addr.state || '';
          const countryName = addr.country || countryVal || '';
          const label = [cityName, state, countryName].filter(Boolean).join(', ');

          // Current time in this timezone
          const currentTime = new Intl.DateTimeFormat('en-US', {
            timeZone: tz,
            hour: '2-digit', minute: '2-digit', second: '2-digit',
            hour12: false,
          }).format(new Date());

          matched.push({ tz, label, lat, lon, currentTime });
        } catch {
          // tz-lookup failed for this coordinate, skip
        }
      }

      if (matched.length === 0) {
        setSearchError('Could not determine timezone for this location. Try manual selection.');
        setShowDropdown(false);
      } else {
        setResults(matched);
        setShowDropdown(true);
      }
    } catch (err) {
      console.error('Search error:', err);
      setSearchError('Search failed. Check your internet connection or use manual selection.');
      setShowDropdown(false);
    } finally {
      setSearching(false);
    }
  };

  const selectResult = (r) => {
    setSelectedTz(r.tz);
    onChange(r.tz);
    setCity('');
    setCountry('');
    setResults([]);
    setShowDropdown(false);
    setSearchError('');
  };

  const handleManualChange = (tz) => {
    setSelectedTz(tz);
    onChange(tz);
  };

  return (
    <div>
      {/* Mode switcher */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
        <button
          type="button"
          className={`btn btn-sm ${mode === 'search' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setMode('search')}
        >
          🔍 Search by City
        </button>
        <button
          type="button"
          className={`btn btn-sm ${mode === 'manual' ? 'btn-primary' : 'btn-ghost'}`}
          onClick={() => setMode('manual')}
        >
          📋 Manual Select
        </button>
      </div>

      {/* ── SEARCH MODE ── */}
      {mode === 'search' && (
        <div ref={dropdownRef}>
          <div style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
            <div className="fg" style={{ flex: 2, marginBottom: 0 }}>
              <label>City Name</label>
              <input
                type="text"
                placeholder="e.g. Roorkee, Tokyo, Lyon, Dubai..."
                value={city}
                onChange={e => setCity(e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="fg" style={{ flex: 1, marginBottom: 0 }}>
              <label>Country (optional but recommended)</label>
              <input
                type="text"
                placeholder="e.g. India, Japan..."
                value={country}
                onChange={e => setCountry(e.target.value)}
                autoComplete="off"
              />
            </div>
          </div>

          {/* Status messages */}
          {searching && (
            <div style={{ fontSize: 12, color: 'var(--blue)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ display: 'inline-block', width: 12, height: 12, border: '2px solid var(--blue)', borderTopColor: 'transparent', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
              Searching OpenStreetMap...
            </div>
          )}

          {searchError && !searching && (
            <div style={{ fontSize: 12, color: 'var(--yellow)', marginBottom: 6, background: 'var(--yellow-light)', border: '1px solid #fcd34d', borderRadius: 6, padding: '6px 10px' }}>
              ⚠️ {searchError}
            </div>
          )}

          {/* Results dropdown */}
          {showDropdown && results.length > 0 && (
            <div style={{ border: '1.5px solid var(--blue-mid)', borderRadius: 8, overflow: 'hidden', marginBottom: 8, boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}>
              {results.map((r, i) => (
                <div
                  key={i}
                  onClick={() => selectResult(r)}
                  style={{
                    padding: '12px 14px', cursor: 'pointer',
                    borderBottom: i < results.length - 1 ? '1px solid var(--gray2)' : 'none',
                    background: '#fff', transition: 'background 0.15s',
                  }}
                  onMouseEnter={e => e.currentTarget.style.background = 'var(--blue-light)'}
                  onMouseLeave={e => e.currentTarget.style.background = '#fff'}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--gray8)' }}>{r.label}</div>
                      <div style={{ fontSize: 11, color: 'var(--gray5)', marginTop: 2 }}>
                        IANA: <code style={{ background: 'var(--gray1)', padding: '1px 5px', borderRadius: 3 }}>{r.tz}</code>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--blue)', fontFamily: 'monospace' }}>{r.currentTime}</div>
                      <div style={{ fontSize: 10, color: 'var(--gray4)' }}>current time</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div style={{ fontSize: 11, color: 'var(--gray4)', marginTop: 4 }}>
            🌍 Powered by OpenStreetMap Nominatim · Covers every city on earth · Free, no API key
          </div>
        </div>
      )}

      {/* ── MANUAL MODE ── */}
      {mode === 'manual' && (
        <div className="fg" style={{ marginBottom: 8 }}>
          <label>Select Timezone from List</label>
          <select
            value={selectedTz}
            onChange={e => handleManualChange(e.target.value)}
          >
            {Object.entries(TZ_GROUPS).map(([group, tzList]) => (
              <optgroup key={group} label={group}>
                {tzList.map(tz => <option key={tz} value={tz}>{TZ_NAMES[tz]}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
      )}

      {/* ── LIVE CLOCK VALIDATION (always visible) ── */}
      {selectedTz && (
        <div style={{
          background: 'linear-gradient(135deg, var(--blue-light), #ecfeff)',
          border: '1.5px solid var(--blue-mid)',
          borderRadius: 10, padding: '12px 16px',
          display: 'flex', alignItems: 'center', gap: 14, marginTop: 10,
        }}>
          <div style={{ fontSize: 28 }}>🕐</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--blue2)', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: 3 }}>
              Current Time in Selected Timezone
            </div>
            <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--blue)', fontFamily: 'monospace', letterSpacing: '0.5px' }}>
              {liveTime || '--:--:--'}
            </div>
            <div style={{ fontSize: 11, color: 'var(--gray5)', marginTop: 2 }}>
              <code style={{ background: 'rgba(37,99,235,0.08)', padding: '1px 6px', borderRadius: 3, fontSize: 10 }}>{selectedTz}</code>
            </div>
          </div>
          <div style={{ textAlign: 'right', fontSize: 11 }}>
            <div style={{ color: 'var(--green)', fontWeight: 700, marginBottom: 3 }}>✅ Verify this</div>
            <div style={{ color: 'var(--gray4)' }}>matches your<br/>device clock</div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}
