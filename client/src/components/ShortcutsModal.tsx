import { AnimatePresence, motion } from 'framer-motion';
import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS = [
  {
    group: 'Global Navigation',
    items: [
      { keys: ['⌘K', 'Ctrl K'], label: 'Open Command Palette' },
      { keys: ['?'], label: 'Toggle Keyboard Cheat-Sheet' },
      { keys: ['Esc'], label: 'Close Drawer or Modal' },
    ],
  },
  {
    group: 'Live Opportunities Feed',
    items: [
      { keys: ['J', 'K'], label: 'Move Down / Up Job Cards' },
      { keys: ['Enter'], label: 'Inspect Job & ATS Diff Drawer' },
      { keys: ['A'], label: 'Queue or Approve Focused Job' },
      { keys: ['D'], label: 'Open Direct Apply ↗ Link' },
      { keys: ['X'], label: 'Report Dead / Expired Link' },
      { keys: ['F'], label: "Toggle Today's Top 10 Focus Mode" },
    ],
  },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 w-full max-w-md rounded-2xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-white/[0.12] shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-white/[0.08] flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                <Keyboard className="w-4 h-4 text-zinc-400" />
                Keyboard Shortcuts
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {SHORTCUT_GROUPS.map((section) => (
                <div key={section.group} className="space-y-2.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                    {section.group}
                  </div>
                  <div className="space-y-2">
                    {section.items.map((item) => (
                      <div
                        key={item.label}
                        className="flex items-center justify-between text-xs text-zinc-700 dark:text-zinc-300"
                      >
                        <span>{item.label}</span>
                        <div className="flex items-center gap-1">
                          {item.keys.map((k) => (
                            <kbd
                              key={k}
                              className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-white/[0.06] border border-zinc-200 dark:border-white/[0.12] font-mono text-[10px] text-zinc-700 dark:text-zinc-200"
                            >
                              {k}
                            </kbd>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
