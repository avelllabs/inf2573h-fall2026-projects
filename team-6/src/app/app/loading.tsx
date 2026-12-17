import { Skeleton } from '@/components/ui/kit';
export default function Loading() {
  return (
    <div className="flex flex-col gap-4" aria-label="Loading your circle" role="status">
      <Skeleton className="h-20" />
      <Skeleton className="h-48" />
    </div>
  );
}
