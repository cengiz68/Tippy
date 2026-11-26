import { availableDays } from "@/lib/queries";
import { DayView } from "@/components/dayview";

export const dynamicParams = false;

export function generateStaticParams() {
  const days = availableDays();
  return (days.length ? days : ["2000-01-01"]).map((day) => ({ day }));
}

export default async function Tag({ params }: { params: Promise<{ day: string }> }) {
  const { day } = await params;
  return <DayView day={day} />;
}
