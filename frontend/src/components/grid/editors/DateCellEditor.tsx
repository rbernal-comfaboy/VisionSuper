"use client";

import React, { useState, useEffect, useRef } from "react";

interface DateEditorParams {
  value: any;
  minDate?: string;
  maxDate?: string;
  onValueChange: (value: any) => void;
  stopEditing: (cancel?: boolean) => void;
}

export const DateCellEditor: React.FC<DateEditorParams> = ({
  value,
  minDate,
  maxDate,
  onValueChange,
  stopEditing,
}) => {
  const [dateValue, setDateValue] = useState<string>(value || "");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const validate = (val: string): string | null => {
    if (!val) return null;
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(val)) {
      return "Formato: YYYY-MM-DD";
    }
    if (minDate && val < minDate) {
      return `Fecha minima: ${minDate}`;
    }
    if (maxDate && val > maxDate) {
      return `Fecha maxima: ${maxDate}`;
    }
    return null;
  };

  const handleBlur = () => {
    const validationError = validate(dateValue);
    if (!validationError) {
      onValueChange(dateValue);
      stopEditing(true);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      stopEditing(false);
    } else if (e.key === "Enter") {
      const validationError = validate(dateValue);
      if (!validationError) {
        onValueChange(dateValue);
        stopEditing(true);
      }
    }
  };

  return (
    <div className="flex flex-col">
      <input
        ref={inputRef}
        type="date"
        value={dateValue}
        min={minDate}
        max={maxDate}
        onChange={(e) => {
          setDateValue(e.target.value);
          setError(validate(e.target.value));
        }}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        className="w-full px-2 py-1 border-0 bg-white text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
        autoFocus
      />
      {error && (
        <span className="text-[10px] text-red-600 px-1 truncate">{error}</span>
      )}
    </div>
  );
};
