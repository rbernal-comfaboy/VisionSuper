"use client";

import React, { useState, useEffect, useRef } from "react";

interface TextMaskEditorParams {
  value: any;
  exactLength?: number;
  padChar?: string;
  padSide?: "left" | "right";
  pattern?: string;
  maxLength?: number;
  onValueChange: (value: any) => void;
  stopEditing: (cancel?: boolean) => void;
}

export const TextMaskCellEditor: React.FC<TextMaskEditorParams> = ({
  value,
  exactLength,
  padChar = "0",
  padSide = "left",
  pattern,
  maxLength,
  onValueChange,
  stopEditing,
}) => {
  const [inputValue, setInputValue] = useState<string>(value || "");
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const formatValue = (val: string): string => {
    if (exactLength && padChar) {
      if (padSide === "left") {
        return val.padStart(exactLength, padChar);
      } else {
        return val.padEnd(exactLength, padChar);
      }
    }
    return val;
  };

  const validate = (val: string): string | null => {
    if (exactLength && val.length !== exactLength) {
      return `Longitud exacta: ${exactLength}`;
    }
    if (maxLength && val.length > maxLength) {
      return `Maximo ${maxLength} caracteres`;
    }
    if (pattern) {
      const regex = new RegExp(pattern);
      if (!regex.test(val)) {
        return `Formato no valido`;
      }
    }
    return null;
  };

  const handleBlur = () => {
    const formatted = formatValue(inputValue);
    const validationError = validate(formatted);
    if (!validationError) {
      onValueChange(formatted);
      stopEditing(true);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      stopEditing(false);
    } else if (e.key === "Enter") {
      const formatted = formatValue(inputValue);
      const validationError = validate(formatted);
      if (!validationError) {
        onValueChange(formatted);
        stopEditing(true);
      }
    }
  };

  return (
    <div className="flex flex-col">
      <input
        ref={inputRef}
        type="text"
        value={inputValue}
        onChange={(e) => {
          setInputValue(e.target.value);
          setError(validate(e.target.value));
        }}
        onBlur={handleBlur}
        onKeyDown={handleKeyDown}
        maxLength={maxLength || undefined}
        className="w-full px-2 py-1 border-0 bg-white text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
        autoFocus
      />
      {error && (
        <span className="text-[10px] text-red-600 px-1 truncate">{error}</span>
      )}
    </div>
  );
};
