import { Router } from 'express';
import listsRouter from './lists.routes';
import resultsRouter from './results.routes';
import smtpRouter from './smtp.routes';
import proxyRouter from './proxy.routes';
import templatesRouter from './templates.routes';
import settingsRouter from './settings.routes';
import logsRouter from './logs.routes';
import domainMxRouter from './domain-mx.routes';

const router = Router();

router.use('/lists', listsRouter);
router.use('/results', resultsRouter);
router.use('/smtp', smtpRouter);
router.use('/proxies', proxyRouter);
router.use('/templates', templatesRouter);
router.use('/settings', settingsRouter);
router.use('/logs', logsRouter);
router.use('/domain-mx', domainMxRouter);

router.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

export default router;
