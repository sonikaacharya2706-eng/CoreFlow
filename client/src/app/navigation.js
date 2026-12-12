/**
 * Left Navigation Configuration (Section 7 & Section 8)
 * Driven exclusively by permissions.js. Short labels, no M1-M5 headings,
 * collapsible accordion groups (one open at a time), empty groups hidden.
 * Notifications and Profile live in the top bar.
 */
import { hasAnyPermission, hasPermission, ROUTE_PERMISSIONS } from './permissions.js';

export const NAV_GROUPS = [
  {
    id: 'home',
    label: 'Home',
    collapsible: false,
    items: [
      {
        label: 'Home',
        path: '/home',
        icon: 'home',
        permission: ROUTE_PERMISSIONS['/home'],
        matchPaths: ['/home', '/dashboard'],
      },
      {
        label: 'Order Food',
        path: '/canteen/order',
        icon: 'utensils',
        permission: ROUTE_PERMISSIONS['/canteen/order'],
        matchPaths: ['/canteen', '/canteen/order', '/canteen/menu'],
      },
      {
        label: 'My Food Orders',
        path: '/canteen/my-orders',
        icon: 'clipboard',
        permission: ROUTE_PERMISSIONS['/canteen/my-orders'],
        matchPaths: ['/canteen/my-orders'],
      },
    ],
  },
  {
    id: 'requests',
    label: 'Requests',
    collapsible: true,
    items: [
      {
        label: 'New Request',
        path: '/requests/new',
        icon: 'plus',
        permission: ROUTE_PERMISSIONS['/requests/new'],
        matchPaths: ['/requests/new', '/m4/raise'],
      },
      {
        label: 'My Requests',
        path: '/requests/mine',
        icon: 'list',
        permission: ROUTE_PERMISSIONS['/requests/mine'],
        matchPaths: ['/requests/mine', '/m4/my-complaints', '/m4/complaints'],
      },
    ],
  },
  {
    id: 'approvals',
    label: 'Approvals',
    collapsible: true,
    items: [
      {
        label: 'Pending',
        path: '/approvals/pending',
        icon: 'clock',
        permission: ROUTE_PERMISSIONS['/approvals/pending'],
      },
      {
        label: 'History',
        path: '/approvals/history',
        icon: 'history',
        permission: ROUTE_PERMISSIONS['/approvals/history'],
      },
      {
        label: 'Delegation',
        path: '/approvals/delegation',
        icon: 'delegate',
        permission: ROUTE_PERMISSIONS['/approvals/delegation'],
      },
    ],
  },
  {
    id: 'my-tasks',
    label: 'My Tasks',
    collapsible: true,
    items: [
      {
        label: 'Assigned Tasks',
        path: '/m4/maintenance-board',
        icon: 'wrench',
        permission: ROUTE_PERMISSIONS['/m4/maintenance-board'],
      },
    ],
  },
  {
    id: 'campus',
    label: 'Campus',
    collapsible: true,
    items: [
      {
        label: 'Rooms',
        path: '/m1/rooms/finder',
        resolvePath: (user) =>
          hasPermission(user, 'rooms.statusBoard') ? '/m1/rooms/status' : '/m1/rooms/finder',
        icon: 'calendar',
        permissions: ['rooms.freeFinder', 'rooms.statusBoard', 'rooms.book'],
        matchPaths: ['/m1/rooms', '/m1/bookings'],
      },
      {
        label: 'Timetable',
        path: '/m1/timetable',
        icon: 'book',
        permission: ROUTE_PERMISSIONS['/m1/timetable'],
        matchPaths: ['/m1/timetable', '/m1/my-schedule'],
      },
      {
        label: 'Events',
        path: '/m5/events',
        icon: 'sparkles',
        permission: ROUTE_PERMISSIONS['/m5/events'],
        matchPaths: ['/m5/'],
      },
      {
        label: 'Lost & Found',
        path: '/m2/board',
        icon: 'package',
        permission: ROUTE_PERMISSIONS['/m2/board'],
        matchPaths: ['/m2/'],
      },
      {
        label: 'Canteen Console',
        path: '/canteen/manage',
        icon: 'utensils',
        permission: ROUTE_PERMISSIONS['/canteen/manage'],
        matchPaths: ['/canteen/manage'],
      },
      {
        label: 'Canteen Sales',
        path: '/canteen/reports',
        icon: 'barChart',
        permission: ROUTE_PERMISSIONS['/canteen/reports'],
        matchPaths: ['/canteen/reports'],
      },
    ],
  },
  {
    id: 'attendance',
    label: 'Attendance',
    collapsible: true,
    items: [
      {
        label: 'Take Attendance',
        path: '/m3/faculty/live',
        icon: 'qr',
        permission: ROUTE_PERMISSIONS['/m3/faculty/live'],
      },
      {
        label: 'Scan',
        path: '/m3/student/scan',
        icon: 'scan',
        permission: ROUTE_PERMISSIONS['/m3/student/scan'],
      },
      {
        label: 'My Attendance',
        path: '/m3/student/my-attendance',
        icon: 'userCheck',
        permission: ROUTE_PERMISSIONS['/m3/student/my-attendance'],
      },
      {
        label: 'Reports',
        path: '/m3/reports',
        icon: 'barChart',
        permission: ROUTE_PERMISSIONS['/m3/reports'],
      },
    ],
  },
  {
    id: 'visitors',
    label: 'Visitors',
    collapsible: true,
    items: [
      {
        label: 'Invite',
        path: '/m3/visitors/register',
        icon: 'users',
        permission: ROUTE_PERMISSIONS['/m3/visitors/register'],
      },
      {
        label: 'Scan Pass',
        path: '/m3/visitors/scan',
        icon: 'shieldCheck',
        permission: ROUTE_PERMISSIONS['/m3/visitors/scan'],
      },
      {
        label: 'On Campus',
        path: '/m3/visitors/on-campus',
        icon: 'history',
        permission: ROUTE_PERMISSIONS['/m3/visitors/on-campus'],
      },
    ],
  },
  {
    id: 'insights',
    label: 'Insights',
    collapsible: true,
    items: [
      {
        label: 'Department Reports',
        path: '/insights/department',
        icon: 'barChart',
        permission: ROUTE_PERMISSIONS['/insights/department'],
      },
      {
        label: 'Institution Reports',
        path: '/insights/institution',
        icon: 'barChart',
        permission: ROUTE_PERMISSIONS['/insights/institution'],
      },
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    collapsible: true,
    items: [
      {
        label: 'Users',
        path: '/admin/users',
        icon: 'users',
        permission: ROUTE_PERMISSIONS['/admin/users'],
      },
      {
        label: 'Approval Rules',
        path: '/admin/approval-rules',
        icon: 'sliders',
        permission: ROUTE_PERMISSIONS['/admin/approval-rules'],
      },
      {
        label: 'Policies',
        path: '/admin/policies',
        icon: 'fileText',
        permission: ROUTE_PERMISSIONS['/admin/policies'],
      },
      {
        label: 'System Logs',
        path: '/admin/audit-logs',
        icon: 'clipboard',
        permission: ROUTE_PERMISSIONS['/admin/audit-logs'],
      },
    ],
  },
];

export const getVisibleNavGroups = (user) => {
  if (!user || !user.role) return [];

  return NAV_GROUPS.map((group) => {
    const visibleItems = group.items
      .filter((item) => {
        if (item.permissions) {
          return hasAnyPermission(user, item.permissions);
        }
        return hasPermission(user, item.permission);
      })
      .map((item) => ({
        ...item,
        path: item.resolvePath ? item.resolvePath(user) : item.path,
      }));

    if (visibleItems.length === 0) return null;
    return {
      ...group,
      items: visibleItems,
    };
  }).filter(Boolean);
};

export const findActiveGroupId = (visibleGroups, pathname) => {
  if (!pathname) return null;
  for (const group of visibleGroups) {
    const matches = group.items.some((item) => {
      if (pathname === item.path || pathname.startsWith(`${item.path}/`)) {
        return true;
      }
      if (Array.isArray(item.matchPaths)) {
        return item.matchPaths.some((prefix) => pathname.startsWith(prefix));
      }
      return false;
    });
    if (matches) return group.id;
  }
  return null;
};
