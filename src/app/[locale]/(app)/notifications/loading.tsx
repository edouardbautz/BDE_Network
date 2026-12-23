import { PageHeaderSkeleton } from '@/components/layout/page-header-skeleton';
import { Skeleton } from '@/components/ui/skeleton';

export default function NotificationsLoading() {
  return (
    <div className="min-h-dvh">
      <PageHeaderSkeleton eyebrow={false} />
      <div className="flex flex-col gap-4">
        <Skeleton className="-mt-3 h-5 w-full max-w-xl" />
        <Skeleton className="h-36 w-full rounded-xl" />
        <Skeleton className="h-[34rem] w-full rounded-xl" />
        <Skeleton className="h-[40rem] w-full rounded-xl" />
      </div>
    </div>
  );
}
