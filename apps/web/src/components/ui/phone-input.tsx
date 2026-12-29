'use client';

import { AlertCircle } from 'lucide-react';
import { useId } from 'react';
import PhoneInput, { type Value as PhoneValue } from 'react-phone-number-input';
import es from 'react-phone-number-input/locale/es';
import 'react-phone-number-input/style.css';
import { cn } from '@/lib/cn';

export interface PhoneInputFieldProps {
  id?: string;
  name?: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  helperText?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  autoComplete?: string;
  className?: string;
}

export function PhoneInputField({
  id,
  name,
  label,
  value,
  onChange,
  helperText,
  error,
  required = false,
  disabled = false,
  placeholder = '11 5555-1234',
  autoComplete = 'tel',
  className,
}: PhoneInputFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const helperId = helperText ? `${inputId}-helper` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [errorId, helperId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={cn('flex w-full flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={inputId} className="text-sm font-semibold text-text-primary">
          {label}
          {required && (
            <span className="ml-1 text-danger-solid" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      <PhoneInput
        id={inputId}
        name={name}
        defaultCountry="AR"
        international
        countryCallingCodeEditable={false}
        labels={es}
        value={(value || undefined) as PhoneValue | undefined}
        onChange={(nextValue) => {
          onChange(nextValue ?? '');
        }}
        disabled={disabled}
        placeholder={placeholder}
        autoComplete={autoComplete}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        countrySelectProps={{
          'aria-label': 'Código de país',
        }}
        numberInputProps={{
          inputMode: 'tel',
          required,
          'aria-invalid': error ? true : undefined,
          'aria-describedby': describedBy,
        }}
        className={cn(
          'canchi-phone-input flex min-h-12 w-full items-center rounded-md border bg-surface-card text-base text-text-primary transition-colors duration-150',
          disabled && 'cursor-not-allowed bg-surface-muted text-text-muted opacity-75',
          error
            ? 'canchi-phone-input--error border-danger-solid'
            : 'border-border-default hover:border-border-strong',
        )}
      />
      {error && (
        <p
          id={errorId}
          role="alert"
          className="flex items-center gap-1.5 text-sm text-status-danger-text"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
      {!error && helperText && (
        <p id={helperId} className="text-sm text-text-secondary">
          {helperText}
        </p>
      )}
    </div>
  );
}
