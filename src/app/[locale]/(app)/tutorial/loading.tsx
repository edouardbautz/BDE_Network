import { PageHeaderSkeleton } from '@/components/layout/page-header-skeleton';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

export default function TutorialLoading() {
  return (
    <>
      <PageHeaderSkeleton />
      <div className="flex flex-col gap-3 sm:gap-4">
        <Skeleton className="h-13 rounded-lg" />
        <Card>
          <CardContent className="flex flex-col gap-4">
            {Array.from({ length: 3 }).map((_, index) => (
              <Skeleton key={index} className="h-14 rounded-lg" />
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
