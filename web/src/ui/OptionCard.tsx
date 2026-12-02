import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";
import styles from "./OptionCard.module.css";

export interface OptionCardProps {
  title: ReactNode;
  description?: ReactNode;
  icon?: IconName;
  /** An image (such as a product mark) in place of the icon. */
  media?: ReactNode;
  meta?: ReactNode;
  badge?: ReactNode;
  selected: boolean;
  /** "radio" for one of many, "checkbox" for any of many. */
  kind?: "radio" | "checkbox";
  disabled?: boolean;
  /** Selected and not changeable, e.g. required by another choice. */
  locked?: boolean;
  lockedReason?: string;
  /** "row" puts the media beside the text; "stacked" puts a large one above it. */
  layout?: "row" | "stacked";
  onSelect: () => void;
}

/** A large, selectable tile: one option of a choice, with its own explanation. */
export function OptionCard({
  title,
  description,
  icon,
  media,
  meta,
  badge,
  selected,
  kind = "radio",
  disabled,
  locked,
  lockedReason,
  layout = "row",
  onSelect,
}: OptionCardProps) {
  const classes = [styles.option, styles[kind], layout === "stacked" && styles.stacked, selected && styles.selected, locked && styles.locked]
    .filter(Boolean)
    .join(" ");
  return (
    <button
      type="button"
      role={kind}
      aria-checked={selected}
      aria-disabled={locked || undefined}
      disabled={disabled}
      title={locked ? lockedReason : undefined}
      className={classes}
      onClick={locked ? undefined : onSelect}
    >
      {media ? (
        <span className={styles.media}>{media}</span>
      ) : icon && (
        <span className={styles.icon}>
          <Icon name={icon} size={24} />
        </span>
      )}
      <span className={styles.text}>
        <span className={styles.titleRow}>
          <span className={styles.title}>{title}</span>
          {badge}
        </span>
        {description && <span className={styles.description}>{description}</span>}
        {meta && <span className={styles.meta}>{meta}</span>}
      </span>
      <span className={styles.mark} aria-hidden="true">
        {selected && <Icon name={locked ? "lock" : "check"} size={12} strokeWidth={3} />}
      </span>
    </button>
  );
}
