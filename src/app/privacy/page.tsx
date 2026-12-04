import InfoPageShell from "../components/InfoPageShell";

export default function PrivacyPage() {
  return (
    <InfoPageShell title="Privacy" eyebrow="DRAFT INFRASTRUCTURE · OWNER AND LEGAL REVIEW REQUIRED">
      <aside>
        This is not a completed privacy policy or legal notice. Do not rely on
        this placeholder as a description of production data practices.
      </aside>
      <p>
        A publishable privacy notice requires an owner-approved and legally
        reviewed description of the data RVNB collects, its purposes, sharing,
        retention, user choices, security practices, and contact process.
        Those terms have not been finalized here.
      </p>
      <h2>Review required before public launch</h2>
      <ul>
        <li>Document actual collection and use across Firebase services and marketplace workflows.</li>
        <li>Define retention, deletion, access, and correction procedures.</li>
        <li>Review third-party services, analytics, maps, and storage disclosures.</li>
        <li>Approve applicable user rights and a verified privacy contact.</li>
      </ul>
    </InfoPageShell>
  );
}
