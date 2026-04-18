import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs-extra';
import { storage } from '../services/storage.service';
import { config } from '../config';

const router = Router();
const upload = multer({ dest: config.uploadsDir });

router.get('/', (req, res) => res.json({ success: true, data: storage.getTemplates() }));

router.get('/:id', (req, res) => {
  const tpl = storage.getTemplate(req.params.id);
  if (!tpl) return res.status(404).json({ success: false, error: 'Template not found' });
  res.json({ success: true, data: tpl });
});

router.post('/', (req, res) => {
  const { name, subject, type, content } = req.body;
  if (!name || !content) return res.status(400).json({ success: false, error: 'name and content are required' });
  const filename = `${name.replace(/\s+/g, '-').toLowerCase()}.${type || 'txt'}`;
  const tpl = storage.createTemplate({
    name, subject: subject || 'Test Email',
    type: (type === 'html' ? 'html' : 'txt') as 'txt' | 'html',
    filename, content,
  });
  // Also save to templates folder
  fs.outputFile(path.join(config.templatesDir, filename), content).catch(() => {});
  res.json({ success: true, data: tpl });
});

router.post('/upload', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, error: 'No file uploaded' });
  const ext = path.extname(req.file.originalname).toLowerCase().replace('.', '');
  if (ext !== 'txt' && ext !== 'html') {
    await fs.remove(req.file.path);
    return res.status(400).json({ success: false, error: 'Only .txt and .html files allowed' });
  }
  const content = await fs.readFile(req.file.path, 'utf-8');
  const name = path.basename(req.file.originalname, path.extname(req.file.originalname));
  const tpl = storage.createTemplate({
    name, subject: req.body.subject || `Test - ${name}`,
    type: ext as 'txt' | 'html',
    filename: req.file.originalname, content,
  });
  await fs.copy(req.file.path, path.join(config.templatesDir, req.file.originalname));
  await fs.remove(req.file.path);
  res.json({ success: true, data: tpl });
});

router.put('/:id', (req, res) => {
  const updated = storage.updateTemplate(req.params.id, req.body);
  if (!updated) return res.status(404).json({ success: false, error: 'Template not found' });
  res.json({ success: true, data: updated });
});

router.delete('/:id', (req, res) => {
  const tpl = storage.getTemplate(req.params.id);
  if (!tpl) return res.status(404).json({ success: false, error: 'Template not found' });
  storage.deleteTemplate(req.params.id);
  fs.remove(path.join(config.templatesDir, tpl.filename)).catch(() => {});
  res.json({ success: true });
});

export default router;
