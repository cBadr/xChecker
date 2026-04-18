import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { Layout } from './components/Layout/Layout';
import { useSocket } from './hooks/useSocket';
import Dashboard from './pages/Dashboard';
import Upload from './pages/Upload';
import Lists from './pages/Lists';
import Results from './pages/Results';
import SMTPManagement from './pages/SMTPManagement';
import Proxies from './pages/Proxies';
import Templates from './pages/Templates';
import Settings from './pages/Settings';
import Logs from './pages/Logs';
import DomainList from './pages/DomainList';

function AppInner() {
  useSocket();
  return (
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="upload" element={<Upload />} />
        <Route path="lists" element={<Lists />} />
        <Route path="results" element={<Results />} />
        <Route path="smtp" element={<SMTPManagement />} />
        <Route path="proxies" element={<Proxies />} />
        <Route path="templates" element={<Templates />} />
        <Route path="settings" element={<Settings />} />
        <Route path="logs" element={<Logs />} />
        <Route path="domain-list" element={<DomainList />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppInner />
      <Toaster
        position="bottom-right"
        toastOptions={{
          className: '!bg-white dark:!bg-gray-800 !text-gray-900 dark:!text-gray-100 !shadow-xl !border !border-gray-200 dark:!border-gray-700 !text-sm',
          duration: 4000,
        }}
      />
    </BrowserRouter>
  );
}
