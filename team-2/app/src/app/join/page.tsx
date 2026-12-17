import type { Metadata } from "next";
import { cleanGardenName } from "@/lib/join";
import { JoinInvite } from "./JoinInvite";

export const metadata: Metadata = {
  title: "Join a garden | Bloom",
  description: "A friend invited you to grow a garden together on Bloom.",
};

// Where a garden invite from the iPhone app lands, signed in or out: open the app, or use Bloom on the web
export default async function JoinPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const garden = cleanGardenName((await searchParams).garden);
  return <JoinInvite garden={garden} />;
}
