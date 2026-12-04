export function ButtonSkeleton({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block h-8 rounded-lg bg-secondary/60 animate-pulse ${className}`}
    />
  );
}