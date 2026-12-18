import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, type BadgeTone } from "@shifoai/ui";

interface ListRowProps {
  icon: LucideIcon;
  label: string;
  value?: string;
  badgeLabel?: string;
  badgeTone?: BadgeTone;
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  danger?: boolean;
  hideChevron?: boolean;
}

export function ListRow({
  icon: Icon,
  label,
  value,
  badgeLabel,
  badgeTone = "neutral",
  href,
  onClick,
  disabled = false,
  danger = false,
  hideChevron = false,
}: ListRowProps) {
  const className = `shifo-list-row${danger ? " shifo-list-row-danger" : ""}`;
  const content: ReactNode = (
    <>
      <Icon className="shifo-list-row-icon" size={24} strokeWidth={1.75} aria-hidden="true" />
      <span className="shifo-list-row-label">{label}</span>
      {badgeLabel ? <Badge tone={badgeTone}>{badgeLabel}</Badge> : null}
      {value ? <span className="shifo-list-row-value">{value}</span> : null}
      {hideChevron || disabled ? null : (
        <ChevronRight className="shifo-list-row-chevron" size={24} strokeWidth={1.75} aria-hidden="true" />
      )}
    </>
  );

  if (href && !disabled) {
    return (
      <Link href={href} className={className}>
        {content}
      </Link>
    );
  }
  if (onClick && !disabled) {
    return (
      <button type="button" className={className} onClick={onClick}>
        {content}
      </button>
    );
  }
  return (
    <div className={className} aria-disabled="true">
      {content}
    </div>
  );
}

export function ListGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="shifo-list-group" aria-label={title}>
      <h2 className="shifo-list-group-title">{title}</h2>
      <ul className="shifo-list">{children}</ul>
    </section>
  );
}

export function ListItem({ children }: { children: ReactNode }) {
  return <li>{children}</li>;
}
