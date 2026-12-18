import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'sb-btn--primary bg-[#1E296B] text-white hover:bg-[#161F54]',
  secondary: 'sb-btn--secondary bg-white text-[#0F172A] hover:bg-[#F8FAFC] border-[#E2E8F0]',
  accent: 'sb-btn--accent bg-[#6D5DFC] text-white hover:bg-[#5B4AE8]',
  ghost: 'sb-btn--ghost bg-transparent text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]',
  danger: 'sb-btn--danger bg-[#DC2626] text-white hover:bg-[#B91C1C]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'sb-btn--sm',
  md: 'sb-btn--md',
  lg: 'sb-btn--lg',
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  children,
  className = '',
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`sb-btn sb-focus-ring ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {loading && (
        <span
          className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
          aria-hidden="true"
        />
      )}
      {children}
    </button>
  );
}
