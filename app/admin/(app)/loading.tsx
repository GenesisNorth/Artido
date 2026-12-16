export default function AdminLoading() {
  return (
    <div aria-busy="true" aria-live="polite" className="animate-pulse space-y-4">
      <span className="sr-only">Loading…</span>
      <div className="h-9 w-64 rounded-xl bg-stone-200" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <div key={i} className="h-24 rounded-2xl bg-white ring-1 ring-stone-200" />)}
      </div>
      <div className="h-64 rounded-2xl bg-white ring-1 ring-stone-200" />
    </div>
  );
}
