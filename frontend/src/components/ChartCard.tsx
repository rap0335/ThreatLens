import type { ReactNode } from 'react';

interface Props {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  onClick?: () => void;
}

export default function ChartCard({ title, subtitle, action, children, className = '', onClick }: Props) {
  return (
    <section className={`panel chart-card ${className}`} onClick={onClick}>
      <header className="panel-head">
        <div>
          <h3>{title}</h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action}
      </header>
      <div className="panel-body">{children}</div>
    </section>
  );
}
