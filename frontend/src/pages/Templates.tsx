import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Trash2, Eye, Upload as UploadIcon, FileText, Code } from 'lucide-react';
import toast from 'react-hot-toast';
import { useDropzone } from 'react-dropzone';
import { templatesApi, settingsApi } from '../services/api';
import { useAppStore } from '../store';
import { LegalWarning } from '../components/common/LegalWarning';
import type { TestTemplate } from '../types';

export default function Templates() {
  const { settings, setSettings } = useAppStore();
  const [templates, setTemplates] = useState<TestTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [preview, setPreview] = useState<TestTemplate | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [form, setForm] = useState({ name: '', subject: 'Test Email', type: 'txt' as 'txt' | 'html', content: '' });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([templatesApi.getAll(), settingsApi.get()]).then(([tpls, s]) => {
      setTemplates(tpls);
      setSettings(s);
      setSelectedId(s.selectedTemplateId || '');
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  const handleSelectDefault = async (id: string) => {
    setSelectedId(id);
    const updated = await settingsApi.update({ selectedTemplateId: id });
    setSettings(updated);
    toast.success('Default template updated');
  };

  const handleSave = async () => {
    if (!form.name || !form.content) { toast.error('Name and content required'); return; }
    setSaving(true);
    try {
      const tpl = await templatesApi.create(form);
      setTemplates(prev => [...prev, tpl]);
      setShowForm(false);
      setForm({ name: '', subject: 'Test Email', type: 'txt', content: '' });
      toast.success('Template saved');
    } catch { toast.error('Save failed'); }
    finally { setSaving(false); }
  };

  const handleUpload = async (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('subject', 'Test Email');
    try {
      await templatesApi.upload(formData);
      const tpls = await templatesApi.getAll();
      setTemplates(tpls);
      toast.success('Template uploaded');
    } catch { toast.error('Upload failed'); }
  };

  const { getRootProps, getInputProps } = useDropzone({
    accept: { 'text/plain': ['.txt'], 'text/html': ['.html'] },
    onDrop: files => files[0] && handleUpload(files[0]),
    maxFiles: 1,
  });

  const handleDelete = async (id: string) => {
    await templatesApi.delete(id);
    setTemplates(prev => prev.filter(t => t.id !== id));
    toast.success('Template deleted');
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <LegalWarning compact />

      <div className="flex gap-2">
        <button onClick={() => setShowForm(true)} className="btn-primary flex items-center gap-1.5 text-sm py-1.5 px-3">
          <Plus size={14} /> New Template
        </button>
        <div {...getRootProps()} className="btn-secondary flex items-center gap-1.5 text-sm py-1.5 px-3 cursor-pointer">
          <input {...getInputProps()} />
          <UploadIcon size={14} /> Upload File
        </div>
      </div>

      {/* Form */}
      <AnimatePresence>
        {showForm && (
          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="card p-5">
            <h3 className="text-sm font-semibold mb-4">Create Template</h3>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Name</label><input className="input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Welcome Email" /></div>
              <div><label className="label">Subject</label><input className="input" value={form.subject} onChange={e => setForm(f => ({ ...f, subject: e.target.value }))} /></div>
              <div className="col-span-2 flex gap-2">
                {(['txt', 'html'] as const).map(t => (
                  <button key={t} onClick={() => setForm(f => ({ ...f, type: t }))}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${form.type === t ? 'bg-brand-600 text-white border-brand-600' : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400'}`}>
                    {t === 'txt' ? <FileText size={12} /> : <Code size={12} />}
                    {t.toUpperCase()}
                  </button>
                ))}
              </div>
              <div className="col-span-2">
                <label className="label">Content</label>
                <textarea className="input h-40 font-mono text-xs" value={form.content}
                  onChange={e => setForm(f => ({ ...f, content: e.target.value }))}
                  placeholder={form.type === 'html' ? '<html>...</html>' : 'Plain text email content...'} />
              </div>
            </div>
            <div className="flex gap-2 mt-3">
              <button onClick={handleSave} disabled={saving} className="btn-primary text-sm">Save</button>
              <button onClick={() => setShowForm(false)} className="btn-secondary text-sm">Cancel</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Preview modal */}
      <AnimatePresence>
        {preview && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            onClick={() => setPreview(null)}>
            <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} exit={{ scale: 0.9 }}
              onClick={e => e.stopPropagation()}
              className="card p-5 max-w-2xl w-full max-h-[80vh] overflow-hidden flex flex-col">
              <div className="flex justify-between mb-3">
                <h3 className="font-semibold">{preview.name} <span className="text-xs text-gray-500">({preview.type.toUpperCase()})</span></h3>
                <button onClick={() => setPreview(null)} className="text-gray-400 hover:text-gray-600">✕</button>
              </div>
              <p className="text-xs text-gray-500 mb-3">Subject: {preview.subject}</p>
              {preview.type === 'html' ? (
                <div className="flex-1 overflow-auto border border-gray-200 dark:border-gray-700 rounded-lg">
                  <iframe srcDoc={preview.content} className="w-full h-96 rounded-lg" title="Preview" />
                </div>
              ) : (
                <pre className="flex-1 overflow-auto text-xs font-mono bg-gray-50 dark:bg-gray-900 p-4 rounded-lg whitespace-pre-wrap">{preview.content}</pre>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Templates grid */}
      {loading ? (
        <div className="flex justify-center py-8"><div className="w-6 h-6 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : templates.length === 0 ? (
        <div className="card p-12 text-center text-gray-400">No templates yet. Create one or upload a .txt/.html file.</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {templates.map(tpl => (
            <div key={tpl.id} className={`card p-4 relative ${selectedId === tpl.id ? 'ring-2 ring-brand-500' : ''}`}>
              {selectedId === tpl.id && (
                <span className="absolute top-2 right-2 text-[10px] bg-brand-500 text-white px-1.5 py-0.5 rounded-full">Default</span>
              )}
              <div className="flex items-start gap-3 mb-3">
                <div className="p-2 bg-brand-50 dark:bg-brand-900/30 rounded-lg">
                  {tpl.type === 'html' ? <Code className="w-5 h-5 text-brand-500" /> : <FileText className="w-5 h-5 text-brand-500" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-sm text-gray-900 dark:text-white truncate">{tpl.name}</p>
                  <p className="text-xs text-gray-500 truncate">{tpl.subject}</p>
                </div>
              </div>
              <div className="flex gap-1.5 mt-auto">
                <button onClick={() => handleSelectDefault(tpl.id)}
                  className={`flex-1 text-xs py-1 rounded-lg border transition-colors ${selectedId === tpl.id ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400' : 'border-gray-200 dark:border-gray-700 text-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800'}`}>
                  {selectedId === tpl.id ? '✓ Default' : 'Set Default'}
                </button>
                <button onClick={() => setPreview(tpl)}
                  className="p-1 rounded hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500">
                  <Eye size={14} />
                </button>
                <button onClick={() => handleDelete(tpl.id)}
                  className="p-1 rounded hover:bg-red-50 dark:hover:bg-red-900/20 text-red-400">
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
