import { NavLink } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  LayoutDashboard, Upload, List, Table2, Server,
  Globe, FileText, Settings, ScrollText, Zap, Wifi, WifiOff, BookMarked,
} from 'lucide-react';
import clsx from 'clsx';
import { useAppStore } from '../../store';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/upload', label: 'Upload List', icon: Upload },
  { to: '/lists', label: 'Lists', icon: List },
  { to: '/results', label: 'Results', icon: Table2 },
  { to: '/smtp', label: 'SMTP Accounts', icon: Server },
  { to: '/proxies', label: 'Proxies', icon: Globe },
  { to: '/templates', label: 'Templates', icon: FileText },
  { to: '/domain-list', label: 'Domain List', icon: BookMarked },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/logs', label: 'Logs', icon: ScrollText },
];

export function Sidebar() {
  const socketConnected = useAppStore(s => s.socketConnected);

  return (
    <aside className="fixed inset-y-0 left-0 w-60 bg-white dark:bg-dark-900 border-r border-gray-200 dark:border-gray-800 flex flex-col z-30">
      {/* Logo */}
      <div className="flex items-center gap-2.5 px-5 py-5 border-b border-gray-200 dark:border-gray-800">
        <div className="w-8 h-8 bg-gradient-to-br from-brand-500 to-purple-600 rounded-lg flex items-center justify-center shadow-lg shadow-brand-500/25">
          <Zap className="w-4.5 h-4.5 text-white" size={18} />
        </div>
        <div>
          <p className="text-sm font-bold text-gray-900 dark:text-white leading-tight">EmailVerifier</p>
          <p className="text-[10px] text-brand-600 dark:text-brand-400 font-semibold tracking-wider uppercase">Pro</p>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) => clsx('sidebar-link', isActive && 'active')}
          >
            <Icon size={16} className="flex-shrink-0" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      {/* Footer */}
      <div className="p-3 border-t border-gray-200 dark:border-gray-800">
        <div className={clsx(
          'flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium',
          socketConnected
            ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20'
            : 'text-red-500 dark:text-red-400 bg-red-50 dark:bg-red-900/20'
        )}>
          {socketConnected
            ? <><Wifi size={13} /> <span>Live Connected</span></>
            : <><WifiOff size={13} /> <span>Disconnected</span></>
          }
          {socketConnected && (
            <motion.div
              className="ml-auto w-1.5 h-1.5 bg-emerald-500 rounded-full"
              animate={{ opacity: [1, 0.3, 1] }}
              transition={{ repeat: Infinity, duration: 2 }}
            />
          )}
        </div>
      </div>
    </aside>
  );
}
