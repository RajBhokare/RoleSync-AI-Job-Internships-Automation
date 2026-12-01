import { useEffect, useState } from 'react';
import { Check, Plus, Save, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { QaCategory, QaVaultEntry } from '../types';

interface QaVaultSectionProps {
  onToast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const CATEGORY_LABELS: Record<QaCategory, string> = {
  availability: 'Availability',
  compensation: 'Compensation',
  motivation: 'Motivation',
  work_auth: 'Location / Work Auth',
  custom: 'Custom',
};

export function QaVaultSection({ onToast }: QaVaultSectionProps) {
  const [entries, setEntries] = useState<QaVaultEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const [newPrompt, setNewPrompt] = useState('');
  const [newCategory, setNewCategory] = useState<QaCategory>('custom');
  const [newAnswer, setNewAnswer] = useState('');
  const [creating, setCreating] = useState(false);

  const loadEntries = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ entries: QaVaultEntry[] }>('/api/qa-vault');
      setEntries(res.entries);
      const map: Record<string, string> = {};
      for (const e of res.entries) map[e.id] = e.answer_text;
      setDrafts(map);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load Q&A Vault', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadEntries();
  }, []);

  const handleSaveEntry = async (entry: QaVaultEntry) => {
    const nextAnswer = (drafts[entry.id] ?? entry.answer_text).trim();
    if (!nextAnswer) return;
    setSavingId(entry.id);
    try {
      const res = await apiFetch<{ entry: QaVaultEntry }>(`/api/qa-vault/${entry.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          question_key: entry.question_key,
          question_variants: entry.question_variants,
          answer_text: nextAnswer,
          category: entry.category,
        }),
      });
      setEntries((prev) => prev.map((e) => (e.id === entry.id ? res.entry : e)));
      onToast('Saved screener response in Q&A Memory Vault.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save Q&A', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPrompt.trim() || !newAnswer.trim()) return;
    setCreating(true);
    try {
      const res = await apiFetch<{ entry: QaVaultEntry }>('/api/qa-vault', {
        method: 'POST',
        body: JSON.stringify({
          question_key: newPrompt.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_'),
          question_variants: [newPrompt.trim()],
          answer_text: newAnswer.trim(),
          category: newCategory,
        }),
      });
      setEntries((prev) => [...prev.filter((x) => x.id !== res.entry.id), res.entry]);
      setDrafts((prev) => ({ ...prev, [res.entry.id]: res.entry.answer_text }));
      setNewPrompt('');
      setNewAnswer('');
      onToast('Added custom prompt to Q&A Memory Vault.', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to create Q&A', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/qa-vault/${id}`, { method: 'DELETE' });
      setEntries((prev) => prev.filter((e) => e.id !== id));
      onToast('Removed prompt from Q&A Vault.', 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to remove entry', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="surface-card rounded-xl p-5 space-y-4">
        <div className="border-b border-zinc-200 dark:border-white/[0.08] pb-3">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Smart Q&amp;A Memory Vault
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Configure standard screener answers once. RoleSync injects these answers into every queued and auto-applied submission payload.
          </p>
        </div>

        {loading ? (
          <div className="py-8 text-center text-xs text-zinc-500">Loading saved Q&amp;A prompts...</div>
        ) : (
          <div className="space-y-3">
            {entries.map((entry) => {
              const currentText = drafts[entry.id] ?? entry.answer_text;
              const dirty = currentText.trim() !== entry.answer_text.trim();
              return (
                <div
                  key={entry.id}
                  className="rounded-xl bg-zinc-50/70 dark:bg-[#09090B] border border-zinc-200 dark:border-white/[0.08] p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          {entry.question_variants[0] || entry.question_key}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-zinc-200/70 dark:bg-white/[0.06] text-[10px] font-mono text-zinc-600 dark:text-zinc-400">
                          {CATEGORY_LABELS[entry.category]}
                        </span>
                      </div>
                      {entry.question_variants.length > 1 && (
                        <div className="text-[11px] text-zinc-500 truncate">
                          Also matches: {entry.question_variants.slice(1).join(' • ')}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={savingId === entry.id || !dirty}
                        onClick={() => void handleSaveEntry(entry)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] inline-flex items-center gap-1 ${
                          dirty ? 'btn-primary' : 'btn-secondary opacity-60'
                        }`}
                      >
                        {dirty ? <Save className="w-3 h-3" /> : <Check className="w-3 h-3" />}
                        {savingId === entry.id ? 'Saving...' : dirty ? 'Save' : 'Saved'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(entry.id)}
                        title="Delete prompt"
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <textarea
                    rows={2}
                    value={currentText}
                    onChange={(e) => setDrafts((prev) => ({ ...prev, [entry.id]: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg input-field text-xs leading-relaxed resize-none"
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add Custom Q&A */}
      <form onSubmit={handleCreate} className="surface-card rounded-xl p-5 space-y-3">
        <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
          Add Custom Screener Question
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input
            value={newPrompt}
            onChange={(e) => setNewPrompt(e.target.value)}
            placeholder="Question (e.g., Are you comfortable with on-site weekends?)"
            className="sm:col-span-2 px-3 py-1.5 rounded-lg input-field text-xs"
          />
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as QaCategory)}
            className="px-3 py-1.5 rounded-lg input-field text-xs"
          >
            <option value="custom">Custom</option>
            <option value="availability">Availability</option>
            <option value="compensation">Compensation</option>
            <option value="motivation">Motivation</option>
            <option value="work_auth">Work Auth / Location</option>
          </select>
        </div>
        <textarea
          rows={2}
          value={newAnswer}
          onChange={(e) => setNewAnswer(e.target.value)}
          placeholder="Your default answer injected into application payloads..."
          className="w-full px-3 py-2 rounded-lg input-field text-xs resize-none"
        />
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={creating || !newPrompt.trim() || !newAnswer.trim()}
            className="px-3.5 py-1.5 rounded-lg btn-primary text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            {creating ? 'Adding...' : 'Add to Vault'}
          </button>
        </div>
      </form>
    </div>
  );
}
