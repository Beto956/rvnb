import Link from "next/link";
import InfoPageShell from "../components/InfoPageShell";

export default function AboutPage() {
  return (
    <InfoPageShell title="About RVNB">
      <p>
        RVNB is being developed as a marketplace to help RV travelers discover
        places to stay and help property owners share suitable RV spaces.
      </p>
      <p>
        The broader concept connects stays with related travel resources,
        including traveler requests, transportation information, insurance
        resources, and community features. Availability and services vary by
        feature; a page or listing is not a guarantee that a transaction or
        service is available.
      </p>
      <h2>Built around clear information</h2>
      <p>
        Listing details, access information, pricing estimates, and host
        confirmation should help people decide whether to continue a
        conversation. RVNB does not currently collect booking payments or
        guarantee that a stay is confirmed.
      </p>
      <p>
        Property owners interested in participating can <Link href="/host-inquiry">send a private hosting inquiry</Link>.
      </p>
    </InfoPageShell>
  );
}
