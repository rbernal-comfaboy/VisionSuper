export interface ValidationRule {
  type: "required" | "enum" | "date" | "numeric_range" | "regex_pattern" | "text_length" | "aggregate";
  message?: string;
  params: {
    allowed_values?: string[];
    format?: string;
    min?: number | string;
    max?: number | string;
    decimals?: number;
    exact?: number;
    pad_char?: string;
    pad_side?: "left" | "right";
    pattern?: string;
    min_length?: number;
    max_length?: number;
    [key: string]: any;
  };
}

export interface AutoFormat {
  type: "pad_left" | "pad_right" | "uppercase" | "lowercase" | "remove_spaces" | "truncate";
  char?: string;
  length?: number;
}

export interface ColumnValidation {
  field: string;
  header_name: string;
  data_type?: "string" | "integer" | "decimal" | "date" | "boolean";
  width?: number;
  editable?: boolean;
  required?: boolean;
  default_value?: any;
  validation?: ValidationRule;
  auto_format?: AutoFormat;
}

export interface ValidationError {
  field: string;
  rowId: number;
  message: string;
  value: any;
}

export function validateCell(
  value: any,
  config: ColumnValidation
): string | null {
  const strValue = value === null || value === undefined ? "" : String(value).trim();

  if (config.required && strValue === "") {
    return config.validation?.message || `El campo "${config.header_name}" es requerido`;
  }

  if (strValue === "" && !config.required) return null;

  const rule = config.validation;
  if (!rule) return null;

  switch (rule.type) {
    case "enum":
      if (rule.params.allowed_values && !rule.params.allowed_values.includes(strValue)) {
        return rule.message || `Valores permitidos: ${rule.params.allowed_values.join(", ")}`;
      }
      break;

    case "date": {
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      if (!dateRegex.test(strValue)) {
        return rule.message || `Formato requerido: YYYY-MM-DD`;
      }
      if (rule.params.min && strValue < rule.params.min) {
        return `Fecha minima: ${rule.params.min}`;
      }
      if (rule.params.max && strValue > rule.params.max) {
        return `Fecha maxima: ${rule.params.max}`;
      }
      break;
    }

    case "numeric_range": {
      const num = Number(strValue);
      if (isNaN(num)) {
        return rule.message || "Debe ser un numero";
      }
      if (rule.params.min !== undefined && num < Number(rule.params.min)) {
        return `Valor minimo: ${rule.params.min}`;
      }
      if (rule.params.max !== undefined && num > Number(rule.params.max)) {
        return `Valor maximo: ${rule.params.max}`;
      }
      if (rule.params.decimals !== undefined) {
        const parts = strValue.split(".");
        if (parts.length > 1 && parts[1].length > rule.params.decimals) {
          return `Maximo ${rule.params.decimals} decimales`;
        }
      }
      break;
    }

    case "text_length": {
      const len = strValue.length;
      if (rule.params.exact !== undefined && len !== rule.params.exact) {
        return `Longitud exacta: ${rule.params.exact} caracteres`;
      }
      if (rule.params.min_length !== undefined && len < rule.params.min_length) {
        return `Minimo ${rule.params.min_length} caracteres`;
      }
      if (rule.params.max_length !== undefined && len > rule.params.max_length) {
        return `Maximo ${rule.params.max_length} caracteres`;
      }
      break;
    }

    case "regex_pattern": {
      if (rule.params.pattern) {
        const regex = new RegExp(rule.params.pattern);
        if (!regex.test(strValue)) {
          return rule.message || `Formato no valido: ${rule.params.pattern}`;
        }
      }
      break;
    }
  }

  return null;
}

export function autoFormatValue(value: any, format: AutoFormat): any {
  if (value === null || value === undefined) return value;

  let strValue = String(value);

  switch (format.type) {
    case "pad_left": {
      const len = format.length || 10;
      const ch = format.char || "0";
      return strValue.padStart(len, ch);
    }
    case "pad_right": {
      const len = format.length || 10;
      const ch = format.char || "0";
      return strValue.padEnd(len, ch);
    }
    case "uppercase":
      return strValue.toUpperCase();
    case "lowercase":
      return strValue.toLowerCase();
    case "remove_spaces":
      return strValue.replace(/\s/g, "");
    case "truncate": {
      const maxLen = format.length || 100;
      return strValue.substring(0, maxLen);
    }
  }

  return value;
}

export function applyDefaultIfEmpty(value: any, defaultValue: any): any {
  const strValue = value === null || value === undefined ? "" : String(value).trim();
  if (strValue === "" && defaultValue !== null && defaultValue !== undefined) {
    return defaultValue;
  }
  return value;
}
