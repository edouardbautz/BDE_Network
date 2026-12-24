/** The date tile of a row (spec 5.3): the weekday in small capitals, the day in large figures. The row says the date in words. */
export function DateTile({
  date,
  locale,
  timeZone,
}: {
  date: Date;
  locale: string;
  timeZone: string;
}) {
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone }).format(date);
  const day = new Intl.DateTimeFormat(locale, { day: 'numeric', timeZone }).format(date);
  return (
    <div
      aria-hidden="true"
      className="bg-surface-2 flex h-12.5 w-12 shrink-0 flex-col items-center justify-center rounded-md"
    >
      <span className="text-micro text-muted-foreground font-bold uppercase">
        {weekday.replace('.', '')}
      </span>
      <span className="text-title-3 tabular leading-none">{day}</span>
    </div>
  );
}
