export default function Loading() {
  return (
    <div className="bg-cream">
      <div className="mx-auto max-w-7xl px-4 py-14">
        <div className="h-12 w-72 animate-pulse rounded-full bg-white" />
        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_22rem]">
          <div className="h-[32rem] animate-pulse rounded-[var(--radius-card)] bg-white" />
          <div className="h-96 animate-pulse rounded-[var(--radius-card)] bg-white" />
        </div>
      </div>
    </div>
  );
}
