import { httpsCallable } from "firebase/functions";
import { functions } from "@/lib/firebase";

export type ProspectiveHostInquiryInput = {
  inquiryId: string;
  city: string;
  region: string;
  propertyType: "rv_space" | "rv_park" | "other";
  message: string;
};

export async function submitProspectiveHostInquiry(input: ProspectiveHostInquiryInput): Promise<void> {
  const callable = httpsCallable<ProspectiveHostInquiryInput, { inquiryId: string; duplicate: boolean }>(
    functions,
    "createProspectiveHostInquiry",
  );
  await callable(input);
}
