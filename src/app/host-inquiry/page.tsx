import type { Metadata } from "next";
import InfoPageShell from "../components/InfoPageShell";
import HostInquiryForm from "./HostInquiryForm";

export const metadata: Metadata = {
  title: "Prospective Host Inquiry | RVNB",
  description: "Privately inquire about sharing an RV space with RVNB.",
};

export default function HostInquiryPage() {
  return (
    <InfoPageShell title="Interested in hosting?">
      <p>
        Tell RVNB generally where your property is and what kind of space you
        may offer. This inquiry is private and is not a listing or a booking.
      </p>
      <HostInquiryForm />
    </InfoPageShell>
  );
}
