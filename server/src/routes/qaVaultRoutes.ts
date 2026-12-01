import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import {
  deleteQaVaultEntry,
  listQaVaultEntries,
  upsertQaVaultEntry,
} from '../services/qaVaultService.js';

const router = Router();

const qaSchema = z.object({
  question_key: z.string().min(2).max(80),
  question_variants: z.array(z.string().min(1)).min(1),
  answer_text: z.string().min(2).max(2000),
  category: z.enum(['availability', 'compensation', 'motivation', 'work_auth', 'custom']).default('custom'),
});

router.get('/', requireAuth, async (req, res) => {
  try {
    const entries = await listQaVaultEntries(req.user!.id);
    res.json({ entries });
  } catch (err) {
    console.error('List QA vault error:', err);
    res.status(500).json({ error: 'Failed to load Q&A Memory Vault' });
  }
});

router.post('/', requireAuth, async (req, res) => {
  try {
    const parsed = qaSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Q&A entry' });
      return;
    }
    const entry = await upsertQaVaultEntry(req.user!.id, parsed.data);
    res.status(201).json({ entry });
  } catch (err) {
    console.error('Create QA entry error:', err);
    res.status(500).json({ error: 'Failed to save Q&A entry' });
  }
});

router.put('/:id', requireAuth, async (req, res) => {
  try {
    const entryId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const parsed = qaSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Q&A entry' });
      return;
    }
    const entry = await upsertQaVaultEntry(req.user!.id, {
      ...parsed.data,
      id: entryId,
    });
    res.json({ entry });
  } catch (err) {
    console.error('Update QA entry error:', err);
    res.status(500).json({ error: 'Failed to update Q&A entry' });
  }
});

router.delete('/:id', requireAuth, async (req, res) => {
  try {
    const entryId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const deleted = await deleteQaVaultEntry(req.user!.id, entryId);
    if (!deleted) {
      res.status(404).json({ error: 'Q&A entry not found' });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    console.error('Delete QA entry error:', err);
    res.status(500).json({ error: 'Failed to delete Q&A entry' });
  }
});

export default router;
