import React, { useState, useEffect, useMemo } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Home,
  Calendar,
  BookOpen,
  PackageSearch,
  PlusCircle,
  ShieldCheck,
  QrCode,
  ScanLine,
  BarChart3,
  UserCheck,
  Users,
  Wrench,
  ClipboardList,
  Sparkles,
  FileText,
  Sliders,
  History,
  Clock,
  ArrowRightLeft,
  ChevronDown,
  ChevronRight,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { getVisibleNavGroups, findActiveGroupId } from '../app/navigation';

const ICON_MAP = {
  home: Home,
  plus: PlusCircle,
  list: ClipboardList,
  clock: Clock,
  history: History,
  delegate: ArrowRightLeft,
  wrench: Wrench,
  calendar: Calendar,
  book: BookOpen,
  sparkles: Sparkles,
  package: PackageSearch,
  qr: QrCode,
  scan: ScanLine,
  userCheck: UserCheck,
  barChart: BarChart3,
  users: Users,
  shieldCheck: ShieldCheck,
  sliders: Sliders,
  fileText: FileText,
  clipboard: ClipboardList,
  utensils: UtensilsCrossed,
};

const Sidebar = ({ isOpen, onClose }) => {
  const user = useAuthStore((state) => state.user);
  const role = user?.role || 'student';
  const location = useLocation();

  const visibleGroups = useMemo(() => getVisibleNavGroups(user), [user]);
  const [openGroupId, setOpenGroupId] = useState(() =>
    findActiveGroupId(visibleGroups, location.pathname)
  );

  // Automatically expand the single group matching the active route
  useEffect(() => {
    const activeGroup = findActiveGroupId(visibleGroups, location.pathname);
    if (activeGroup) {
      setOpenGroupId(activeGroup);
    }
  }, [location.pathname, visibleGroups]);

  // Accordion behavior: only one collapsible group open at a time
  const toggleGroup = (groupId) => {
    setOpenGroupId((prev) => (prev === groupId ? null : groupId));
  };

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-sm lg:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-slate-900 text-slate-300 transition-transform duration-300 ease-in-out lg:static lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="flex h-16 items-center justify-between px-5 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-tr from-brand-600 to-teal-400 flex items-center justify-center text-white font-bold text-sm shadow-md shrink-0">
              PP
            </div>
            <div className="min-w-0">
              <h1 className="font-bold text-white text-sm tracking-wide truncate">
                PeerPulse
              </h1>
              <p className="text-[10px] text-teal-400 font-medium tracking-wider uppercase truncate">
                {user?.designation || role}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close navigation menu"
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Groups */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1.5" aria-label="Main navigation">
          {visibleGroups.map((group) => {
            if (!group.collapsible) {
              return (
                <div key={group.id} className="space-y-1 pb-1">
                  {group.items.map((item) => {
                    const Icon = ICON_MAP[item.icon] || Home;
                    return (
                      <NavLink
                        key={item.path}
                        to={item.path}
                        onClick={() => onClose && onClose()}
                        className={({ isActive }) =>
                          `flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                            isActive
                              ? 'bg-brand-600 text-white shadow-sm'
                              : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                          }`
                        }
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </NavLink>
                    );
                  })}
                </div>
              );
            }

            const isExpanded = openGroupId === group.id;

            return (
              <div key={group.id} className="space-y-1">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={isExpanded}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-left text-xs font-semibold text-slate-300 hover:bg-slate-800/80 hover:text-white transition"
                >
                  <span className="truncate">{group.label}</span>
                  {isExpanded ? (
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                  )}
                </button>

                {isExpanded && (
                  <div className="space-y-1 pl-2">
                    {group.items.map((item) => {
                      const Icon = ICON_MAP[item.icon] || ClipboardList;
                      return (
                        <NavLink
                          key={item.path}
                          to={item.path}
                          onClick={() => onClose && onClose()}
                          className={({ isActive }) =>
                            `flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-all ${
                              isActive
                                ? 'bg-brand-600 text-white shadow-sm'
                                : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                            }`
                          }
                        >
                          <Icon className="h-4 w-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* User info footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/40">
          <div className="flex items-center space-x-3">
            <div className="h-8 w-8 rounded-full bg-brand-700 text-white flex items-center justify-center font-bold text-xs uppercase shadow-inner shrink-0">
              {user?.name ? user.name.slice(0, 2) : 'PP'}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">
                {user?.name || 'Institutional User'}
              </p>
              <p className="text-[11px] text-slate-400 truncate capitalize">
                {user?.designation || role}
              </p>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
