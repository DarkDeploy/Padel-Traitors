/** Labelled way back, top-left of a screen: "‹ Games", "‹ Setup", "‹ Back". */
export default function BackLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button className="back-link" onClick={onClick}>
      <span aria-hidden="true">‹</span> {label}
    </button>
  );
}
