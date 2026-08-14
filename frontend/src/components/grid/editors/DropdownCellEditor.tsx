"use client";

import React, { useState, useEffect, useRef } from "react";
import type { ICellEditorParams } from "ag-grid-community";

interface DropdownEditorParams {
  value: any;
  allowedValues: string[];
  valueMap?: Record<string, string>;
  onValueChange: (value: any) => void;
  stopEditing: (cancel?: boolean) => void;
}

export const DropdownCellEditor: React.FC<DropdownEditorParams> = ({
  value,
  allowedValues,
  valueMap,
  onValueChange,
  stopEditing,
}) => {
  const [selected, setSelected] = useState<string>(value || "");
  const selectRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    selectRef.current?.focus();
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelected(e.target.value);
    onValueChange(e.target.value);
    stopEditing(true);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      stopEditing(false);
    } else if (e.key === "Enter") {
      onValueChange(selected);
      stopEditing(true);
    }
  };

  return (
    <select
      ref={selectRef}
      value={selected}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      className="w-full h-full px-2 py-1 border-0 bg-white text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
      autoFocus
    >
      <option value="">-- Seleccionar --</option>
      {allowedValues.map((v) => (
        <option key={v} value={v}>
          {valueMap?.[v] || v}
        </option>
      ))}
    </select>
  );
};
