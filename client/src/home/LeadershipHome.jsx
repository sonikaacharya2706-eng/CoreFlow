import React from 'react';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import Card from '../components/common/Card';
import Button from '../components/common/Button';
import { hasPermission } from '../app/permissions';

const LeadershipHome = ({ user, dashboard }) => {
  const role = user?.role;
  const stats = dashboard.stats || {};

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-l-4 border-l-brand-600 p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Active Classrooms</span>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{stats.totalClassrooms ?? 0}</p>
        </Card>
        <Card className="border-l-4 border-l-teal-500 p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Upcoming Events</span>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{stats.activeEvents ?? 0}</p>
        </Card>
        <Card className="border-l-4 border-l-amber-500 p-4">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Pending Room Bookings</span>
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{stats.pendingBookings ?? 0}</p>
        </Card>
        {role !== 'management' && (
          <Card className="border-l-4 border-l-rose-500 p-4">
            <span className="text-[11px] font-semibold text-slate-400 uppercase">Open Tickets</span>
            <p className="text-2xl font-bold text-rose-600 dark:text-rose-400 mt-1">{stats.openComplaints ?? 0}</p>
          </Card>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {hasPermission(user, 'rooms.book') && (
          <Card
            title="Pending Room Bookings"
            action={
              <Link to="/m1/bookings">
                <Button size="sm" variant="outline">Review</Button>
              </Link>
            }
          >
            {dashboard.pendingBookingsList?.length ? (
              <div className="space-y-3">
                {dashboard.pendingBookingsList.map((booking) => (
                  <div key={booking._id} className="border-b last:border-0 pb-2 last:pb-0 text-xs">
                    <p className="font-bold">{booking.purpose}</p>
                    <p className="text-slate-500">
                      {booking.classroom?.roomNo} · {booking.requestedBy?.name}
                    </p>
                    <p className="text-slate-400">
                      {format(new Date(booking.date), 'MMM d')} · {booking.startTime}–{booking.endTime}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 py-4 text-center">No room bookings waiting for review.</p>
            )}
          </Card>
        )}

        {role !== 'management' && hasPermission(user, 'complaints.viewDetail') && (
          <Card
            title="Open Tickets"
            action={
              hasPermission(user, 'complaints.assign') ? (
                <Link to="/m4/manager">
                  <Button size="sm" variant="outline">Manage</Button>
                </Link>
              ) : null
            }
          >
            {dashboard.recentComplaints?.length ? (
              <div className="space-y-3">
                {dashboard.recentComplaints.map((complaint) => (
                  <div key={complaint._id} className="border-b last:border-0 pb-2 last:pb-0 text-xs">
                    <Link to={`/m4/complaints/${complaint._id}`} className="font-bold hover:underline">
                      {complaint.ticketId} · {complaint.category}
                    </Link>
                    <p className="text-slate-500">
                      {complaint.building}, {complaint.room} · {complaint.raisedBy?.name}
                    </p>
                    <p className="text-slate-400 capitalize">{complaint.status.replace('_', ' ')}</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 py-4 text-center">No open tickets.</p>
            )}
          </Card>
        )}
      </div>
    </div>
  );
};

export default LeadershipHome;
