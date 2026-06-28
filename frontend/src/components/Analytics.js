import { useEffect, useRef } from 'react';
import { Chart, registerables } from 'chart.js';
Chart.register(...registerables);

export default function Analytics({ meetings, participants }) {
  const replyRef = useRef();
  const monthRef = useRef();
  const attendRef = useRef();
  const charts = useRef({});

  useEffect(() => {
    const destroy = (key) => { if (charts.current[key]) { charts.current[key].destroy(); delete charts.current[key]; } };
    const tc = '#475569'; const gc = 'rgba(0,0,0,0.06)';

    // Reply Distribution (renamed from RSVP)
    destroy('reply');
    const rv = { yes: 0, no: 0, maybe: 0, already_in: 0, pending: 0 };
    meetings.forEach(m => (m.invitedParticipants || []).forEach(p => {
      const r = (m.rsvps || []).find(x => String(x.participant?._id || x.participant) === String(p._id || p));
      if (r) rv[r.status] = (rv[r.status] || 0) + 1;
      else rv.pending++;
    }));
    if (replyRef.current) charts.current['reply'] = new Chart(replyRef.current, {
      type: 'doughnut',
      data: {
        labels: ["I'll join", "Can't join", 'Maybe', 'Already in', 'No reply'],
        datasets: [{ data: [rv.yes, rv.no, rv.maybe, rv.already_in, rv.pending], backgroundColor: ['#22c55e', '#ef4444', '#f59e0b', '#0891b2', '#e2e8f0'], borderWidth: 2, borderColor: '#fff' }]
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { color: tc, font: { size: 11 }, boxWidth: 10, padding: 12 } } } }
    });

    // Monthly trend
    destroy('month');
    const mo = {};
    meetings.forEach(m => { const k = m.date.slice(0, 7); mo[k] = (mo[k] || 0) + 1; });
    const sk = Object.keys(mo).sort();
    if (monthRef.current) charts.current['month'] = new Chart(monthRef.current, {
      type: 'line',
      data: { labels: sk.length ? sk : ['No data'], datasets: [{ data: sk.length ? sk.map(k => mo[k]) : [0], borderColor: '#4f46e5', backgroundColor: 'rgba(79,70,229,0.08)', borderWidth: 2, pointRadius: 4, tension: 0.4, fill: true }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { color: tc, font: { size: 10 } }, grid: { color: gc } }, y: { ticks: { color: tc, font: { size: 10 } }, grid: { color: gc }, beginAtZero: true } } }
    });

    // Attendance rate per meeting
    destroy('attend');
    const attLabels = meetings.slice(0, 8).map(m => m.title.slice(0, 12));
    const attData = meetings.slice(0, 8).map(m => {
      const total = (m.invitedParticipants || []).length;
      if (!total) return 0;
      const joined = (m.rsvps || []).filter(r => r.status === 'yes' || r.status === 'already_in').length;
      return Math.round((joined / total) * 100);
    });
    if (attendRef.current) charts.current['attend'] = new Chart(attendRef.current, {
      type: 'bar',
      data: { labels: attLabels.length ? attLabels : ['No meetings'], datasets: [{ label: 'Join rate %', data: attData.length ? attData : [0], backgroundColor: 'rgba(34,197,94,0.6)', borderRadius: 6, borderWidth: 0 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { color: tc, font: { size: 10 } }, grid: { color: gc } }, y: { ticks: { color: tc, font: { size: 10 }, callback: v => v + '%' }, grid: { color: gc }, beginAtZero: true, max: 100 } } }
    });

    return () => { Object.keys(charts.current).forEach(k => { if (charts.current[k]) { charts.current[k].destroy(); delete charts.current[k]; } }); };
  }, [meetings, participants]);

  const totalMeetings = meetings.length;
  const totalParticipants = participants.length;
  const upcoming = meetings.filter(m => new Date(`${m.date}T${m.time}:00`) > new Date()).length;
  const completed = totalMeetings - upcoming;
  const totalJoined = meetings.reduce((sum, m) => sum + (m.rsvps || []).filter(r => r.status === 'yes' || r.status === 'already_in').length, 0);
  const totalInvited = meetings.reduce((sum, m) => sum + (m.invitedParticipants || []).length, 0);
  const overallRate = totalInvited > 0 ? Math.round((totalJoined / totalInvited) * 100) : 0;

  return (
    <div>
      <div className="page-head"><div className="page-title">📈 Analytics</div><div className="page-sub">Meeting trends and reply statistics.</div></div>

      {/* Summary stats */}
      <div className="stats-grid" style={{ marginBottom: 20 }}>
        <div className="stat-card"><div className="stat-num">{totalMeetings}</div><div className="stat-lbl">Total Meetings</div><div className="stat-icon" style={{ color: '#2563eb', fontSize: 28 }}>📅</div></div>
        <div className="stat-card"><div className="stat-num">{upcoming}</div><div className="stat-lbl">Upcoming</div><div className="stat-icon" style={{ color: '#16a34a', fontSize: 28 }}>🔜</div></div>
        <div className="stat-card"><div className="stat-num">{completed}</div><div className="stat-lbl">Completed</div><div className="stat-icon" style={{ color: '#64748b', fontSize: 28 }}>✔</div></div>
        <div className="stat-card"><div className="stat-num">{overallRate}%</div><div className="stat-lbl">Avg Join Rate</div><div className="stat-icon" style={{ color: '#16a34a', fontSize: 28 }}>✅</div></div>
      </div>

      <div className="charts-grid">
        <div className="chart-box"><div className="chart-label">Reply Distribution</div><div className="chart-wrap"><canvas ref={replyRef}></canvas></div></div>
        <div className="chart-box"><div className="chart-label">Meetings per Month</div><div className="chart-wrap"><canvas ref={monthRef}></canvas></div></div>
        <div className="chart-box" style={{ gridColumn: '1 / -1' }}><div className="chart-label">Join Rate per Meeting (%)</div><div className="chart-wrap"><canvas ref={attendRef}></canvas></div></div>
      </div>
    </div>
  );
}
