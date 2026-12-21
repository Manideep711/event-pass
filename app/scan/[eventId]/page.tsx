import Scanner from "./Scanner";

export const metadata = { title: "Gate scanner · EventPass", robots: { index: false } };

export default async function ScanPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  return <Scanner eventId={eventId} />;
}
