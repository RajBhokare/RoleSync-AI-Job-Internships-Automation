export function BrandLogo({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-label="RoleSync"
    >
      <rect
        x="2"
        y="2"
        width="20"
        height="20"
        rx="5"
        className="fill-zinc-900 dark:fill-zinc-100"
      />
      <path
        d="M7.5 9.5H14.5M14.5 9.5L12 7M14.5 9.5L12 12"
        className="stroke-white dark:stroke-zinc-950"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M16.5 14.5H9.5M9.5 14.5L12 12M9.5 14.5L12 17"
        className="stroke-zinc-400 dark:stroke-zinc-500"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
