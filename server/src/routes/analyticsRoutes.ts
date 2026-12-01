import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getUserAnalyticsSummary } from '../services/analyticsService.js';

const router = Router();

router.get('/', requireAuth, async (req, res) => {
  try {
    const analytics = await getUserAnalyticsSummary(req.user!.id);
    res.json(analytics);
  } catch (err) {
    console.error('Analytics error:', err);
    res.status(500).json({ error: 'Failed to compute skill-gap analytics' });
  }
});

export default router;
