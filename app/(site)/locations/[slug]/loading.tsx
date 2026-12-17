export default function LocationLoading() {
  return (
    <div aria-busy="true" aria-label="Loading location">
      <section className="bg-turquoise">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 pb-16 pt-12 lg:grid-cols-2">
          <div className="space-y-4">
            <div className="h-4 w-32 animate-pulse rounded-full bg-white/30" />
            <div className="h-16 w-3/4 animate-pulse rounded-2xl bg-white/30" />
            <div className="h-5 w-2/3 animate-pulse rounded-full bg-white/20" />
          </div>
          <div className="aspect-[16/10] animate-pulse rounded-[var(--radius-card)] bg-white/20" />
        </div>
      </section>
    </div>
  );
}
