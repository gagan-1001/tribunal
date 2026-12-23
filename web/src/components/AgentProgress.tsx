import type { AgentView } from '../api/types';
import { StatusBadge } from './Badges';

function ProgressGroup({
  title,
  agents,
}: {
  readonly title: string;
  readonly agents: readonly AgentView[];
}) {
  if (agents.length === 0) return null;
  return (
    <div className="progress-group">
      <h3>{title}</h3>
      <ul className="progress-list">
        {agents.map((agent) => (
          <li key={agent.id} className="progress-row">
            <span className="progress-name">{agent.name}</span>
            <span data-testid={`progress-status-${agent.id}`}>
              <StatusBadge status={agent.status} />
            </span>
            <span className="meta">
              {agent.attempts.length > 0
                ? `Attempt ${agent.attempts[agent.attempts.length - 1]?.attemptNumber ?? 1}`
                : 'No attempt yet'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** All seven agents, advocates then judges, each with its own written status. */
export function AgentProgress({ agents }: { readonly agents: readonly AgentView[] }) {
  return (
    <section className="panel" aria-labelledby="progress-heading" data-testid="agent-progress">
      <h2 id="progress-heading">Progress</h2>
      <ProgressGroup
        title="Advocates"
        agents={agents.filter((agent) => agent.stage === 'ADVOCATE')}
      />
      <ProgressGroup title="Judges" agents={agents.filter((agent) => agent.stage === 'JUDGE')} />
    </section>
  );
}
