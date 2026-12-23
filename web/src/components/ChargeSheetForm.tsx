import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import type {
  CaseInfo,
  ChargeSheet,
  ChargeSheetIssue,
  TribunalVersion,
} from '../api/types';
import { ApiError, describeApiError, startRun } from '../api/client';
import { friendlyIssueMessage } from '../domain';
import { Link } from '../routing/router';

type TextFieldKey = keyof CaseInfo['limits']['text'];
type ListFieldKey = keyof CaseInfo['limits']['lists'];

const TEXT_FIELDS: ReadonlyArray<{
  readonly key: TextFieldKey;
  readonly label: string;
  readonly multiline: boolean;
}> = [
  { key: 'caseId', label: 'Case ID', multiline: false },
  { key: 'title', label: 'Case title', multiline: false },
  { key: 'source', label: 'Source', multiline: false },
  { key: 'defendant', label: 'Defendant', multiline: false },
  { key: 'affectedParty', label: 'Affected party', multiline: false },
  { key: 'act', label: 'Act', multiline: true },
  { key: 'question', label: 'Exact question', multiline: true },
  { key: 'judgmentType', label: 'Judgment type', multiline: true },
  { key: 'noteToJudges', label: 'Note to judges', multiline: true },
];

const LIST_FIELDS: ReadonlyArray<{
  readonly key: ListFieldKey;
  readonly label: string;
  readonly singular: string;
}> = [
  { key: 'agreedFacts', label: 'Agreed facts', singular: 'agreed fact' },
  { key: 'openQuestions', label: 'Open questions', singular: 'open question' },
  { key: 'evidenceRules', label: 'Evidence rules', singular: 'evidence rule' },
  { key: 'exclusions', label: 'Exclusions', singular: 'exclusion' },
];

interface SubmissionError {
  readonly code: string;
  readonly message: string;
  readonly runId: string | null;
  readonly issues: readonly ChargeSheetIssue[];
}

function fieldId(field: string, item?: number): string {
  return item === undefined ? `charge-field-${field}` : `charge-field-${field}-${item}`;
}

/** Only string-valued fields pass through here, so the cast is exact. */
function withText(current: ChargeSheet, field: TextFieldKey, value: string): ChargeSheet {
  return { ...current, [field]: value } as ChargeSheet;
}

/** Only list-valued fields pass through here, so the cast is exact. */
function withList(
  current: ChargeSheet,
  field: ListFieldKey,
  value: readonly string[],
): ChargeSheet {
  return { ...current, [field]: value } as ChargeSheet;
}

function IssueMessages({
  id,
  issues,
}: {
  readonly id: string;
  readonly issues: readonly ChargeSheetIssue[];
}) {
  if (issues.length === 0) return null;
  return (
    <div id={id} className="field-errors">
      {issues.map((issue, index) => (
        <p className="field-error" key={index}>
          {friendlyIssueMessage(issue)}
        </p>
      ))}
    </div>
  );
}

export function ChargeSheetForm({
  caseInfo,
  onStarted,
}: {
  readonly caseInfo: CaseInfo;
  readonly onStarted: (runId: string) => void;
}) {
  const [draft, setDraft] = useState<ChargeSheet>(() => caseInfo.chargeSheet);
  const [version, setVersion] = useState<TribunalVersion>(1);
  const [issues, setIssues] = useState<readonly ChargeSheetIssue[]>([]);
  const [submissionError, setSubmissionError] = useState<SubmissionError | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const summaryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (submissionError !== null) summaryRef.current?.focus();
  }, [submissionError]);

  const issuesFor = (field: string, item?: number) =>
    issues.filter((issue) => issue.field === field && issue.item === item);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setIssues([]);
    setSubmissionError(null);
    try {
      const accepted = await startRun({ version, chargeSheet: draft });
      onStarted(accepted.runId);
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        setIssues(error.issues);
        setSubmissionError({
          code: error.code,
          message: error.message,
          runId: error.runId,
          issues: error.issues,
        });
      } else {
        setIssues([]);
        setSubmissionError({
          code: 'NETWORK',
          message: describeApiError(error),
          runId: null,
          issues: [],
        });
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key !== 'Enter') return;
    const target = event.target;
    // A textarea keeps Enter as a new line, and a button keeps Enter as its
    // own activation. Any other control must not submit the form implicitly.
    if (
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLButtonElement ||
      target instanceof HTMLAnchorElement
    ) {
      return;
    }
    event.preventDefault();
  };

  const versionIssues = issuesFor('version');

  return (
    <form
      className="charge-form"
      onSubmit={(event) => void handleSubmit(event)}
      onKeyDown={handleKeyDown}
      noValidate
    >
      <p className="public-notice" role="note">
        {caseInfo.notice}
      </p>

      {submissionError !== null && (
        <div
          className="submission-summary"
          data-testid="submission-summary"
          tabIndex={-1}
          ref={summaryRef}
          role="alert"
          aria-live="polite"
        >
          <h2>
            {submissionError.code === 'INVALID_CHARGE_SHEET' || submissionError.code === 'INVALID_VERSION'
              ? 'The charge sheet needs corrections'
              : submissionError.code === 'ACTIVE_RUN'
                ? 'Another trial is active'
                : submissionError.code === 'DAILY_LIMIT'
                  ? 'Daily limit reached'
                  : 'The trial could not start'}
          </h2>
          <p>{submissionError.message}</p>
          {submissionError.issues.length > 0 && (
            <ul className="summary-issues">
              {submissionError.issues.map((issue, index) => (
                <li key={index}>
                  <button
                    type="button"
                    className="link-button"
                    onClick={() =>
                      document.getElementById(fieldId(issue.field, issue.item))?.focus()
                    }
                  >
                    {friendlyIssueMessage(issue)}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {submissionError.runId !== null && (
            <p>
              <Link to={`/runs/${submissionError.runId}`}>Open the active trial</Link>
            </p>
          )}
        </div>
      )}

      <fieldset className="field-group">
        <legend>The charge sheet</legend>
        {TEXT_FIELDS.map(({ key, label, multiline }) => {
          const id = fieldId(key);
          const fieldIssues = issuesFor(key);
          const errorId = `${id}-errors`;
          const common = {
            id,
            value: draft[key],
            'aria-invalid': fieldIssues.length > 0,
            'aria-describedby': fieldIssues.length > 0 ? errorId : undefined,
            onChange: (
              event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
            ) => setDraft((current) => withText(current, key, event.target.value)),
          };
          return (
            <div className="field" key={key}>
              <label htmlFor={id}>{label}</label>
              {multiline ? <textarea {...common} rows={3} /> : <input type="text" {...common} />}
              <p className="hint">
                {draft[key].length} / {caseInfo.limits.text[key]} characters
              </p>
              <IssueMessages id={errorId} issues={fieldIssues} />
            </div>
          );
        })}

        <div className="field">
          <span className="field-label">Allowed verdicts</span>
          <p className="fixed-values">
            {draft.allowedVerdicts.map((verdict) => (
              <span className="chip" key={verdict}>
                {verdict}
              </span>
            ))}
          </p>
          <p className="hint">Fixed by the case. Judges choose only between these two values.</p>
        </div>
      </fieldset>

      {LIST_FIELDS.map(({ key, label, singular }) => {
        const limit = caseInfo.limits.lists[key];
        const items = draft[key];
        const headerIssues = issuesFor(key);
        const legendId = `charge-list-${key}-legend`;
        return (
          <fieldset className="field-group" key={key} aria-labelledby={legendId}>
            <legend id={legendId}>{label}</legend>
            <p className="hint">
              {limit.minItems}–{limit.maxItems} items, each up to {limit.maxItemLength}{' '}
              characters.
            </p>
            <IssueMessages id={`${fieldId(key)}-errors`} issues={headerIssues} />
            {items.map((item, index) => {
              const itemNumber = index + 1;
              const id = fieldId(key, itemNumber);
              const itemIssues = issuesFor(key, itemNumber);
              const errorId = `${id}-errors`;
              return (
                <div className="item-row" key={index}>
                  <div className="item-input">
                    <label htmlFor={id}>
                      {singular.charAt(0).toUpperCase()}
                      {singular.slice(1)} {itemNumber}
                    </label>
                    <textarea
                      id={id}
                      rows={2}
                      value={item}
                      aria-invalid={itemIssues.length > 0}
                      aria-describedby={itemIssues.length > 0 ? errorId : undefined}
                      onChange={(event) =>
                        setDraft((current) =>
                          withList(
                            current,
                            key,
                            current[key].map((value, position) =>
                              position === index ? event.target.value : value,
                            ),
                          ),
                        )
                      }
                    />
                    <p className="hint">
                      {item.length} / {limit.maxItemLength} characters
                    </p>
                    <IssueMessages id={errorId} issues={itemIssues} />
                  </div>
                  <button
                    type="button"
                    className="secondary"
                    disabled={items.length <= limit.minItems}
                    aria-label={`Remove ${singular} ${itemNumber}`}
                    onClick={() =>
                      setDraft((current) =>
                        withList(
                          current,
                          key,
                          current[key].filter((_, position) => position !== index),
                        ),
                      )
                    }
                  >
                    Remove
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              className="secondary"
              disabled={items.length >= limit.maxItems}
              aria-label={`Add ${singular}`}
              onClick={() =>
                setDraft((current) => {
                  const next = [...current[key], ''];
                  return withList(current, key, next);
                })
              }
            >
              Add {singular}
            </button>
          </fieldset>
        );
      })}

      <fieldset className="field-group version-choice">
        <legend>Version</legend>
        <p className="hint">
          Both versions use the same charge sheet, profiles, sequence and output formats. They
          differ only in the models that play the participants.
        </p>
        <IssueMessages id={fieldId('version')} issues={versionIssues} />
        <div aria-describedby={versionIssues.length > 0 ? fieldId('version') : undefined}>
        {caseInfo.versions.map((info) => {
          const id = `version-${info.version}`;
          return (
            <label className="version-option" key={info.version} htmlFor={id}>
              <span className="version-option-header">
                <input
                  id={id}
                  type="radio"
                  name="version"
                  value={info.version}
                  checked={version === info.version}
                  onChange={() => setVersion(info.version)}
                />
                <span className="version-option-title">Version {info.version}</span>
              </span>
              <span className="version-option-description">{info.description}</span>
              <ul className="version-models">
                {info.participants.map((participant) => (
                  <li key={participant.id}>
                    <span>{participant.name}</span>{' '}
                    <span className="model">{participant.model}</span>
                  </li>
                ))}
              </ul>
            </label>
          );
        })}
        </div>
      </fieldset>

      <div className="start-bar">
        <button type="submit" className="primary" disabled={submitting}>
          {submitting ? 'Starting…' : `Start Version ${version} trial`}
        </button>
        <p className="hint">
          The trial runs on the server. You can leave this page and reopen the trial from Recent
          trials.
        </p>
      </div>
    </form>
  );
}
