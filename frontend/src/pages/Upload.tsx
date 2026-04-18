import { useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { Upload as UploadIcon, FileText, X, CheckCircle, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import { listsApi } from '../services/api';
import { useAppStore } from '../store';

export default function UploadPage() {
  const navigate = useNavigate();
  const { setLists, lists } = useAppStore();
  const [file, setFile] = useState<File | null>(null);
  const [listName, setListName] = useState('');
  const [preview, setPreview] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [autoStart, setAutoStart] = useState(true);

  const onDrop = useCallback((acceptedFiles: File[]) => {
    const f = acceptedFiles[0];
    if (!f) return;
    setFile(f);
    setListName(f.name.replace(/\.(csv|txt)$/i, ''));

    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result as string;
      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l.includes('@')).slice(0, 20);
      setPreview(lines);
    };
    reader.readAsText(f);
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop, accept: { 'text/csv': ['.csv'], 'text/plain': ['.txt'] }, maxFiles: 1,
  });

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('name', listName || file.name);
      const newList = await listsApi.upload(formData);
      setLists([newList, ...lists]);
      toast.success(`List "${newList.name}" uploaded — ${newList.totalCount.toLocaleString()} emails`);

      if (autoStart) {
        await listsApi.verify(newList.id);
        toast.success('Verification started');
      }
      navigate('/lists');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      {/* Dropzone */}
      <div
        {...getRootProps()}
        className={`card p-10 border-2 border-dashed text-center cursor-pointer transition-all duration-200
          ${isDragActive
            ? 'border-brand-500 bg-brand-50/50 dark:bg-brand-900/20'
            : 'border-gray-200 dark:border-gray-700 hover:border-brand-400 dark:hover:border-brand-600'
          }`}
      >
        <input {...getInputProps()} />
        <motion.div
          animate={isDragActive ? { scale: 1.05 } : { scale: 1 }}
          className="flex flex-col items-center gap-3"
        >
          <div className="w-14 h-14 rounded-2xl bg-brand-100 dark:bg-brand-900/40 flex items-center justify-center">
            <UploadIcon className="w-7 h-7 text-brand-600 dark:text-brand-400" />
          </div>
          {isDragActive ? (
            <p className="text-brand-600 dark:text-brand-400 font-medium">Drop the file here</p>
          ) : (
            <>
              <div>
                <p className="font-semibold text-gray-900 dark:text-white">Drag & drop your email list</p>
                <p className="text-sm text-gray-500 mt-1">or click to browse — supports <strong>.csv</strong> and <strong>.txt</strong> files</p>
              </div>
              <p className="text-xs text-gray-400">Max file size: 50MB</p>
            </>
          )}
        </motion.div>
      </div>

      <AnimatePresence>
        {file && (
          <motion.div
            initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="space-y-4"
          >
            {/* File info */}
            <div className="card p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <FileText className="w-5 h-5 text-brand-500" />
                <div>
                  <p className="text-sm font-medium text-gray-900 dark:text-white">{file.name}</p>
                  <p className="text-xs text-gray-500">{(file.size / 1024).toFixed(1)} KB</p>
                </div>
              </div>
              <button onClick={() => { setFile(null); setPreview([]); }}>
                <X className="w-4 h-4 text-gray-400 hover:text-gray-600" />
              </button>
            </div>

            {/* List name */}
            <div>
              <label className="label">List Name</label>
              <input className="input" value={listName}
                onChange={e => setListName(e.target.value)}
                placeholder="My email list" />
            </div>

            {/* Preview */}
            {preview.length > 0 && (
              <div className="card p-4">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
                  Preview (first {preview.length} emails)
                </p>
                <div className="space-y-1 max-h-48 overflow-y-auto">
                  {preview.map((email, i) => (
                    <div key={i} className="flex items-center gap-2 text-xs">
                      <CheckCircle className="w-3 h-3 text-emerald-500 flex-shrink-0" />
                      <span className="font-mono text-gray-600 dark:text-gray-400">{email}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Options */}
            <label className="flex items-center gap-3 cursor-pointer">
              <input type="checkbox" checked={autoStart} onChange={e => setAutoStart(e.target.checked)}
                className="w-4 h-4 rounded text-brand-500" />
              <span className="text-sm text-gray-700 dark:text-gray-300">
                Automatically start verification after upload
              </span>
            </label>

            {/* Warning */}
            <div className="flex items-start gap-2 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/50 rounded-lg p-3">
              <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
              <p className="text-xs text-amber-700 dark:text-amber-400">
                Ensure you have proper consent and authorization before verifying or emailing these addresses.
              </p>
            </div>

            {/* Submit */}
            <button onClick={handleUpload} disabled={uploading || !file}
              className="btn-primary w-full flex items-center justify-center gap-2 py-2.5">
              {uploading ? (
                <><div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> Uploading...</>
              ) : (
                <><UploadIcon size={16} /> Upload & Process</>
              )}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
