import { Router } from 'express';
import { storage } from '../services/storage.service';

const router = Router();

router.get('/', (req, res) => res.json({ success: true, data: storage.getSettings() }));

router.put('/', (req, res) => {
  const updated = storage.updateSettings(req.body);
  res.json({ success: true, data: updated });
});

export default router;
