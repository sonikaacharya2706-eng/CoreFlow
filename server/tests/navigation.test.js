import { describe, it, expect } from 'vitest';
import {
  NAV_GROUPS,
  getVisibleNavGroups,
  findActiveGroupId,
} from '../../client/src/app/navigation.js';
import { ROLES } from '../../client/src/app/permissions.js';

describe('Step 3: Left Navigation Menu (client/src/app/navigation.js)', () => {
  it('uses short group labels with zero M1-M5 headings and excludes Notifications/Profile', () => {
    const labels = NAV_GROUPS.map((g) => g.label);
    expect(labels).toEqual([
      'Home',
      'Requests',
      'Approvals',
      'My Tasks',
      'Campus',
      'Attendance',
      'Visitors',
      'Insights',
      'Administration',
    ]);

    for (const group of NAV_GROUPS) {
      expect(group.label).not.toMatch(/\bM[1-5]\b/);
      for (const item of group.items) {
        expect(item.label).not.toMatch(/Notifications|Profile/i);
      }
    }
  });

  it('hides empty groups and exposes only permitted groups for every role', () => {
    for (const role of ROLES) {
      const groups = getVisibleNavGroups({ role, committees: [] });
      expect(groups.length).toBeGreaterThan(0);
      for (const g of groups) {
        expect(g.items.length).toBeGreaterThan(0);
      }
    }
  });

  it('shows System Admin only Home and Administration (no approvals or campus grievances)', () => {
    const groups = getVisibleNavGroups({ role: 'admin', committees: [] });
    expect(groups.map((g) => g.id)).toEqual(['home', 'administration']);
    expect(groups[1].items.map((i) => i.label)).toEqual([
      'Users',
      'Approval Rules',
      'Policies',
      'System Logs',
    ]);
  });

  it('shows Student only permitted groups and points Rooms to Free Room Finder', () => {
    const groups = getVisibleNavGroups({ role: 'student', committees: [] });
    expect(groups.map((g) => g.id)).toEqual([
      'home',
      'requests',
      'campus',
      'attendance',
      'visitors',
    ]);

    const campus = groups.find((g) => g.id === 'campus');
    const roomsItem = campus.items.find((i) => i.label === 'Rooms');
    expect(roomsItem.path).toBe('/m1/rooms/finder');

    const attendance = groups.find((g) => g.id === 'attendance');
    expect(attendance.items.map((i) => i.label)).toEqual(['Scan', 'My Attendance']);
  });

  it('shows Security Visitor scanning, On Campus, and Lost & Found without Approvals or Insights', () => {
    const groups = getVisibleNavGroups({ role: 'security', committees: [] });
    expect(groups.map((g) => g.id)).toEqual(['home', 'requests', 'campus', 'visitors']);

    const visitors = groups.find((g) => g.id === 'visitors');
    expect(visitors.items.map((i) => i.label)).toEqual(['Invite', 'Scan Pass', 'On Campus']);
  });

  it('shows Committee members My Tasks while plain Faculty does not see My Tasks', () => {
    const plainFacultyGroups = getVisibleNavGroups({ role: 'faculty', committees: [] });
    expect(plainFacultyGroups.some((g) => g.id === 'my-tasks')).toBe(false);

    const committeeFacultyGroups = getVisibleNavGroups({
      role: 'faculty',
      committees: ['grievance'],
    });
    expect(committeeFacultyGroups.some((g) => g.id === 'my-tasks')).toBe(true);
  });

  it('resolves the active group ID for single-open-group accordion behavior', () => {
    const hodGroups = getVisibleNavGroups({ role: 'hod', committees: [] });
    expect(findActiveGroupId(hodGroups, '/approvals/pending')).toBe('approvals');
    expect(findActiveGroupId(hodGroups, '/m1/bookings')).toBe('campus');
    expect(findActiveGroupId(hodGroups, '/insights/department')).toBe('insights');
    expect(findActiveGroupId(hodGroups, '/m3/reports')).toBe('attendance');
  });
});
