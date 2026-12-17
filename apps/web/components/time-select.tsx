"use client";

import { TIME_OPTIONS_15 } from "../lib/time-options";

export function TimeSelect({
  value,
  onChange,
  ariaLabel,
}: {
  value: string;
  onChange: (next: string) => void;
  ariaLabel: string;
}) {
  const options =
    TIME_OPTIONS_15.includes(value) || !value ? TIME_OPTIONS_15 : [value, ...TIME_OPTIONS_15];
  return (
    <select
      className="shifo-select"
      aria-label={ariaLabel}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );
}
