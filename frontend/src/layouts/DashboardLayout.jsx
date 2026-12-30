import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Heart, LayoutDashboard, Brain, Smile, BookOpen, CalendarDays, Users, Library,
  ShieldAlert, BarChart3, LogOut, Menu, Moon, Sun, ClipboardList, Flag, UserCog,
} from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import NotificationBell from '../components/dashboard/NotificationBell';

const NAV_BY_ROLE = {
  student: [
    { to: '/dashboard/student', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/dashboard/student/chat', label: 'AI Assistant', icon: Brain },
    { to: '/dashboard/student/assessments', label: 'Assessments', icon: ClipboardList },
    { to: '/dashboard/student/mood', label: 'Mood Tracker', icon: Smile },
    { to: '/dashboard/student/journal', label: 'Journal', icon: BookOpen },
    { to: '/dashboard/student/appointments', label: 'Appointments', icon: CalendarDays },
    { to: '/dashboard/student/forum', label: 'Community', icon: Users },
    { to: '/dashboard/student/resources', label: 'Resources', icon: Library },
  ],
  volunteer: [
    { to: '/dashboard/volunteer', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/dashboard/volunteer/moderation', label: 'Moderation Queue', icon: Flag },
    { to: '/dashboard/volunteer/activity', label: 'My Activity', icon: ClipboardList },
  ],
  counselor: [
    { to: '/dashboard/counselor', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/dashboard/counselor/appointments', label: 'Appointments', icon: CalendarDays },
    { to: '/dashboard/counselor/students', label: 'Student History', icon: Users },
    { to: '/dashboard/counselor/profile', label: 'My Profile', icon: UserCog },
  ],
  admin: [
    { to: '/dashboard/admin', label: 'Analytics', icon: BarChart3, end: true },
    { to: '/dashboard/admin/users', label: 'Manage Users', icon: UserCog },
    { to: '/dashboard/admin/resources', label: 'Resources', icon: Library },
    { to: '/dashboard/admin/emergency', label: 'Emergency Alerts', icon: ShieldAlert },
    { to: '/dashboard/admin/reports', label: 'Reports & Feedback', icon: ClipboardList },
  ],
};

const DashboardLayout = () => {
  const { user, logout } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(() => (
    typeof window === 'undefined' ? true : window.innerWidth >= 768
  ));

  const navItems = NAV_BY_ROLE[user?.role] || [];
  const closeSidebarOnMobile = () => {
    if (window.innerWidth < 768) setSidebarOpen(false);
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-sand-100 dark:bg-ink-900">
      {/* Sidebar */}
      <aside
        className={`fixed z-40 inset-y-0 left-0 w-64 bg-teal-600 dark:bg-ink-850 text-white dark:text-sage-100 dark:border-r dark:border-white/[0.06] transform transition-transform duration-200
        ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="flex items-center justify-between gap-2 px-6 py-5 border-b border-white/10">
          <div className="flex items-center gap-2 font-display text-xl font-semibold">
            <Heart className="w-6 h-6 fill-amber-400 text-amber-400" strokeWidth={1.5} />
            MindMitra
          </div>
          <button
            className="focus-ring p-1.5 rounded-xl hover:bg-white/10"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
          >
            <Menu className="w-6 h-6 text-white" />
          </button>
        </div>
        <nav className="px-3 py-4 flex flex-col gap-1">
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={closeSidebarOnMobile}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  isActive ? 'bg-white/15 text-white dark:bg-sage-400/15 dark:text-sage-50 dark:ring-1 dark:ring-inset dark:ring-sage-400/20' : 'text-white/70 hover:bg-white/10 hover:text-white dark:text-sage-300 dark:hover:bg-white/[0.06] dark:hover:text-sage-50'
                }`
              }
            >
              <Icon className="w-4 h-4" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="absolute bottom-0 left-0 right-0 p-3 border-t border-white/10">
          <button onClick={handleLogout} className="flex items-center gap-3 px-3 py-2.5 w-full rounded-xl text-sm font-medium text-white/70 hover:bg-white/10 hover:text-white dark:text-sage-300 dark:hover:bg-[#e08b72]/10 dark:hover:text-[#f0a58d] transition-colors">
            <LogOut className="w-4 h-4" />
            Log out
          </button>
        </div>
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 bg-black/30 z-30 md:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Main */}
      <div className={`flex flex-col min-w-0 min-h-screen transition-all duration-200 ${sidebarOpen ? 'md:ml-64' : 'md:ml-0'}`}>
        <header className="flex items-center justify-between px-6 py-4 bg-sand-50 dark:bg-ink-900/80 dark:backdrop-blur-xl border-b border-teal-600/10 dark:border-white/[0.06]">
          {!sidebarOpen ? (
            <button
              className="focus-ring p-1.5 rounded-xl hover:bg-teal-600/10 dark:hover:bg-white/[0.06]"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              aria-expanded={sidebarOpen}
            >
              <Menu className="w-6 h-6 text-teal-700 dark:text-sage-100" />
            </button>
          ) : (
            <div />
          )}
          <div className="flex items-center gap-4">
            <NotificationBell />
            <button onClick={toggleTheme} className="focus-ring p-2 rounded-full hover:bg-teal-600/10 dark:hover:bg-white/[0.06]" aria-label="Toggle dark mode">
              {isDark ? <Sun className="w-5 h-5 text-amber-400" /> : <Moon className="w-5 h-5 text-teal-700 dark:text-sage-300" />}
            </button>
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-full bg-amber-400 text-teal-900 dark:text-ink-950 flex items-center justify-center font-semibold text-sm">
                {user?.name?.charAt(0)?.toUpperCase() || '?'}
              </div>
              <div className="hidden sm:block text-sm">
                <p className="font-semibold text-teal-800 dark:text-sage-50 leading-tight">{user?.name}</p>
                <p className="text-teal-600/70 dark:text-sage-300 capitalize text-xs">{user?.role}</p>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-6 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default DashboardLayout;