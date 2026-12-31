import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  MapContainer,
  TileLayer,
  Circle,
  CircleMarker,
  Popup,
} from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { officer } from '../../services/api';

const NANDED_CENTER = [19.1383, 77.3210];

// Bounding box covering Nanded district (south-west corner to north-east corner)
const NANDED_BOUNDS = [
  [18.25, 76.90], // SW
  [19.95, 78.15], // NE
];

const SEVERITY_COLORS = {
  high: { color: '#dc2626', fillColor: '#ef4444', fillOpacity: 0.35 },
  medium: { color: '#ea580c', fillColor: '#f97316', fillOpacity: 0.3 },
  low: { color: '#ca8a04', fillColor: '#eab308', fillOpacity: 0.25 },
};

const PRIORITY_COLORS = {
  Critical: '#991b1b',
  High: '#dc2626',
  Medium: '#2563eb',
  Low: '#16a34a',
};

export default function HotspotMap() {
  const [hotspots, setHotspots] = useState([]);
  const [points, setPoints] = useState([]);
  const [days, setDays] = useState(30);
  const [minCount, setMinCount] = useState(2);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setError('');
      try {
        const params = { days, minCount };
        if (status) params.status = status;

        const data = await officer.hotspots(params);
        if (!active) return;

        setHotspots(data?.hotspots || []);
        setPoints(data?.points || []);
      } catch (err) {
        if (!active) return;
        setError(err.message || 'Failed to load hotspot data');
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, [days, minCount, status]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* Filters */}
      <div className="an-filters">
        <label className="an-field">
          <span>Period</span>
          <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
            <option value={365}>Last 1 year</option>
          </select>
        </label>

        <label className="an-field">
          <span>Min complaints</span>
          <select
            value={minCount}
            onChange={(e) => setMinCount(Number(e.target.value))}
          >
            <option value={1}>1+</option>
            <option value={2}>2+</option>
            <option value={3}>3+</option>
            <option value={5}>5+</option>
          </select>
        </label>

        <label className="an-field">
          <span>Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option value="Submitted">Submitted</option>
            <option value="Approved">Approved</option>
            <option value="Assigned">Assigned</option>
            <option value="In_Progress">In Progress</option>
            <option value="Completed">Completed</option>
            <option value="Resolved">Resolved</option>
            <option value="Disputed">Disputed</option>
          </select>
        </label>

        <div className="an-count">
          {loading ? (
            'Loading...'
          ) : (
            <>
              <b>{hotspots.length}</b> hotspot(s)
              <i />
              <b>{points.length}</b> mapped complaint(s)
            </>
          )}
        </div>
      </div>

      {error && (
        <div style={{ color: '#dc2626', fontSize: '0.9rem' }}>{error}</div>
      )}

      {/* Map */}
      <div
        style={{
          height: '420px',
          width: '100%',
          borderRadius: '10px',
          overflow: 'hidden',
          border: '1px solid #cbd5e1',
        }}
      >
        <MapContainer
          center={NANDED_CENTER}
          zoom={10}
          minZoom={10}
          maxZoom={18}
          maxBounds={NANDED_BOUNDS}
          maxBoundsViscosity={1.0}
          style={{ height: '100%', width: '100%' }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {/* Hotspot cluster circles */}
          {hotspots.map((spot, idx) => {
            const style = SEVERITY_COLORS[spot.severity] || SEVERITY_COLORS.low;
            const radiusMeters = Math.min(300 + spot.count * 120, 1500);

            return (
              <Circle
                key={`${spot.center.latitude}-${spot.center.longitude}-${idx}`}
                center={[spot.center.latitude, spot.center.longitude]}
                radius={radiusMeters}
                pathOptions={{
                  color: style.color,
                  fillColor: style.fillColor,
                  fillOpacity: style.fillOpacity,
                  weight: 2,
                }}
              >
                <Popup>
                  <div style={{ minWidth: '180px' }}>
                    <strong style={{ textTransform: 'capitalize' }}>
                      {spot.severity} Hotspot ({spot.count} complaints)
                    </strong>
                    <div style={{ marginTop: '6px', fontSize: '0.85rem' }}>
                      <div>
                        <b>Categories:</b> {spot.categories.join(', ')}
                      </div>
                      <div style={{ marginTop: '4px' }}>
                        <b>Tickets:</b> {spot.tickets.join(', ')}
                      </div>
                    </div>
                  </div>
                </Popup>
              </Circle>
            );
          })}

          {/* Individual complaint pins */}
          {points.map((pt) => (
            <CircleMarker
              key={pt.id}
              center={[pt.latitude, pt.longitude]}
              radius={6}
              pathOptions={{
                color: '#ffffff',
                weight: 1.5,
                fillColor: PRIORITY_COLORS[pt.priority] || '#2563eb',
                fillOpacity: 0.9,
              }}
            >
              <Popup>
                <div style={{ minWidth: '160px', fontSize: '0.85rem' }}>
                  <b>{pt.ticketId}</b>
                  <div>Status: {pt.status}</div>
                  <div>Priority: {pt.priority}</div>
                  {pt.address && <div>Location: {pt.address}</div>}
                  <div style={{ marginTop: '6px' }}>
                    <Link to={`/officer/complaints/${pt.id}`}>
                      View complaint
                    </Link>
                  </div>
                </div>
              </Popup>
            </CircleMarker>
          ))}
        </MapContainer>
      </div>

      {/* Legend */}
      <div
        style={{
          display: 'flex',
          gap: '16px',
          fontSize: '0.85rem',
          color: '#334155',
        }}
      >
        <span>
          <strong style={{ color: '#dc2626' }}>●</strong> High (5+ complaints)
        </span>
        <span>
          <strong style={{ color: '#ea580c' }}>●</strong> Medium (3–4)
        </span>
        <span>
          <strong style={{ color: '#ca8a04' }}>●</strong> Low (1–2)
        </span>
      </div>
    </div>
  );
}