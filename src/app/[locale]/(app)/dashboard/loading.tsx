import { Skeleton } from '@/components/ui/skeleton';

/** The home page as it will be for most: a title and its sentence, the one accent card, and the next dates beside it. Whoever has
 * something to do sees it above; the page is at least one screen high, so that the footer never moves inside it. */
export default function DashboardLoading() {
  return (
    <div className="min-h-dvh">
      <div className="flex flex-col gap-2 pt-2 pb-4 sm:pt-0 sm:pb-6">
        <Skeleton className="h-3.5 w-20" />
        <Skeleton className="h-8 w-48" />
      </div>
      <div className="-mt-2 mb-4 flex h-5.5 items-center sm:-mt-3 sm:mb-5">
        <Skeleton className="h-3.5 w-96 max-w-full" />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-12">
        <Skeleton className="h-60 rounded-xl sm:rounded-3xl lg:col-span-8" />
        <div className="bg-surface elev-1 flex flex-col gap-4 rounded-xl p-5 sm:rounded-2xl sm:p-5.5 lg:col-span-4">
          <Skeleton className="h-4 w-40" />
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="flex items-center gap-3">
              <Skeleton className="h-12.5 w-12 shrink-0 rounded-md" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-3 w-56 max-w-full" />
                <Skeleton className="h-3 w-36 max-w-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
