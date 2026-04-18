import { Router } from 'express';
import { storage } from '../services/storage.service';

const router = Router();

router.get('/', (req, res) => {
  const { level, category, listId, limit = '200', offset = '0' } = req.query as Record<string, string>;
  const logs = storage.getLogs(
    parseInt(limit, 10),
    parseInt(offset, 10),
    { level, category, listId }
  );
  res.json({ success: true, data: logs });
});

router.delete('/', (req, res) => {
  storage.clearLogs();
  res.json({ success: true });
});

export default router;
