import InfoPageShell from "../components/InfoPageShell";

const questions = [
  ["Does submitting a booking request confirm a stay?",
    "No. A request is an inquiry until the host reviews and approves it through the available booking workflow."],
  ["Are availability and prices guaranteed?",
    "Availability can require host confirmation. Price displays may be estimates and can exclude variable charges; review the itemized details and confirm with the host."],
  ["Does RVNB process payments?",
    "Payment collection, refunds, and payouts are not currently part of the local Phase 2 marketplace implementation."],
  ["Can I request space if I cannot find a suitable listing?",
    "The Request a Spot area lets travelers share accommodation needs. Submitting a request does not guarantee a match."],
  ["Where can I get support?",
    "RVNB has not published a verified public support contact channel yet. See the Contact page for the current status."],
];

export default function FaqPage() {
  return (
    <InfoPageShell title="Frequently Asked Questions">
      <p>These answers describe the current intended marketplace workflow, not a promise of availability or service.</p>
      {questions.map(([question, answer]) => (
        <section key={question}>
          <h2>{question}</h2>
          <p>{answer}</p>
        </section>
      ))}
    </InfoPageShell>
  );
}
