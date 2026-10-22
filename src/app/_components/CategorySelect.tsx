import { MODEL_CATEGORIES } from "@/domain/category";
import { categoryLabel } from "./format";

export function CategorySelect({
  value,
  onChange,
  ariaLabel,
}: {
  value: string;
  onChange: (category: string) => void;
  ariaLabel?: string;
}) {
  return (
    <select
      className="cat-select"
      aria-label={ariaLabel ?? "分类"}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {value === "unconfirmed" ? (
        <option value="unconfirmed" disabled>
          {categoryLabel("unconfirmed")}
        </option>
      ) : null}
      {MODEL_CATEGORIES.map((category) => (
        <option key={category} value={category}>
          {categoryLabel(category)}
        </option>
      ))}
    </select>
  );
}
