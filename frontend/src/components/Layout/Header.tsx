import { Sun, Moon, Bell } from 'lucide-react';
import { motion } from 'framer-motion';
import { useAppStore } from '../../store';
import { useLocation } from 'react-router-dom';

const PAGE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/upload': 'Upload List',
  '/lists': 'Lists Management',
  '/results': 'Results Table',
  '/smtp': 'SMTP Management',
  '/proxies': 'Proxies Management',
  '/templates': 'Test Templates',
  '/settings': 'Settings',
  '/logs': 'System Logs',
};

export function Header() {
  const { isDark, toggleTheme, liveLogs } = useAppStore();
  const location = useLocation();
  const title = PAGE_TITLES[location.pathname] || 'EmailVerifier Pro';
  const errorCount = liveLogs.filter(l => l.level === 'error').length;

  return (
    <header className="sticky top-0 z-20 flex items-center justify-between h-14 px-6
                       bg-white/80 dark:bg-dark-900/80 backdrop-blur-md
                       border-b border-gray-200 dark:border-gray-800">
      <h1 className="text-lg font-semibold text-gray-900 dark:text-white">{title}</h1>

      <div className="flex items-center gap-2">
        {/* Notification bell */}
        <button className="relative p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
          <Bell size={18} className="text-gray-500 dark:text-gray-400" />
          {errorCount > 0 && (
            <span className="absolute top-1 right-1 w-4 h-4 bg-red-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
              {errorCount > 9 ? '9+' : errorCount}
            </span>
          )}
        </button>

        {/* Theme toggle */}
        <motion.button
          whileTap={{ scale: 0.9 }}
          onClick={toggleTheme}
          className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          title={isDark ? 'Switch to Light mode' : 'Switch to Dark mode'}
        >
          {isDark
            ? <Sun size={18} className="text-yellow-500" />
            : <Moon size={18} className="text-gray-500" />
          }
        </motion.button>
      </div>
    </header>
  );
}
