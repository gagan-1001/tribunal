import type { StoredChargeSheetView } from '../api/types';
import { formatDateTime } from '../domain';

function Field({ label, children }: { readonly label: string; readonly children: string }) {
  return (
    <div className="record-field">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function ListField({
  label,
  items,
  numbered = false,
  idPrefix,
}: {
  readonly label: string;
  readonly items: readonly string[];
  readonly numbered?: boolean;
  readonly idPrefix?: string;
}) {
  const itemsView = items.map((item, index) => (
    <li key={index} id={idPrefix === undefined ? undefined : `${idPrefix}-${index + 1}`}>
      {item}
    </li>
  ));
  return (
    <section className="record-list">
      <h3>{label}</h3>
      {numbered ? <ol>{itemsView}</ol> : <ul>{itemsView}</ul>}
    </section>
  );
}

/** The exact charge sheet stored with the run, with numbered facts for fact links. */
export function ChargeSheetDetails({
  chargeSheet,
}: {
  readonly chargeSheet: StoredChargeSheetView;
}) {
  return (
    <details className="charge-sheet-details">
      <summary>Open the charge sheet used in this trial</summary>
      <div className="charge-sheet-record">
        <h2>{chargeSheet.title}</h2>
        <dl className="record-fields">
          <Field label="Case ID">{chargeSheet.caseId}</Field>
          <Field label="Source">{chargeSheet.source}</Field>
          <Field label="Defendant">{chargeSheet.defendant}</Field>
          <Field label="Affected party">{chargeSheet.affectedParty}</Field>
          <Field label="Act">{chargeSheet.act}</Field>
          <Field label="Question">{chargeSheet.question}</Field>
          <Field label="Allowed verdicts">{chargeSheet.allowedVerdicts.join(' · ')}</Field>
          <Field label="Judgment type">{chargeSheet.judgmentType}</Field>
          <Field label="Note to judges">{chargeSheet.noteToJudges}</Field>
        </dl>
        <ListField label="Agreed facts" items={chargeSheet.agreedFacts} numbered idPrefix="fact" />
        <ListField label="Open questions" items={chargeSheet.openQuestions} />
        <ListField label="Evidence rules" items={chargeSheet.evidenceRules} />
        <ListField label="Exclusions" items={chargeSheet.exclusions} />
        <p className="meta">Stored {formatDateTime(chargeSheet.createdAt)}.</p>
      </div>
    </details>
  );
}
