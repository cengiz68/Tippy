import { availableDays } from "@/lib/queries";
import { localDay } from "@/lib/sync";
import { DayView } from "@/components/dayview";

export default function Home() {
  const today = localDay(0);
  const days = availableDays();
  const day = days.find((d) => d >= today) ?? days.at(-1) ?? today;
  return <DayView day={day} />;
}
