export default function Loading() {
  return (
    <div className="bg-cream">
      <div className="mx-auto max-w-5xl px-4 py-14">
        <div className="h-12 w-64 animate-pulse rounded-full bg-white" />
        <div className="mt-8 grid gap-8 lg:grid-cols-[20rem_1fr]">
          <div className="h-72 animate-pulse rounded-[var(--radius-card)] bg-turquoise/30" />
          <div className="h-[36rem] animate-pulse rounded-[var(--radius-card)] bg-white" />
        </div>
      </div>
    </div>
  );
}
