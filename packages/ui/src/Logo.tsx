import React from 'react';

export interface SignalBenchLogoProps {
  variant?: 'light' | 'dark-monochrome' | 'dark-pill';
  compact?: boolean;
  className?: string;
}

/**
 * WelHire Test Labs canonical logo lockup.
 */
export function SignalBenchLogo({
  variant = 'light',
  compact = false,
  className = '',
}: SignalBenchLogoProps) {
  const img = (
    <img
      src="/images/welhire-test-labs-logo.png"
      alt="WelHire Test Labs"
      style={{
        height: compact ? '28px' : '36px',
        width: 'auto',
        maxWidth: compact ? '124px' : '164px',
        objectFit: 'contain',
        display: 'block',
        flexShrink: 0,
      }}
      className={`select-none ${className}`}
    />
  );

  if (variant === 'dark-pill' || variant === 'dark-monochrome') {
    return (
      <span
        style={{
          background: 'rgba(255, 255, 255, 0.96)',
          backdropFilter: 'blur(8px)',
          padding: compact ? '4px 8px' : '6px 12px',
          borderRadius: '10px',
          display: 'inline-flex',
          alignItems: 'center',
          flexShrink: 0,
        }}
      >
        {img}
      </span>
    );
  }

  return (
    <span
      style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}
      className="select-none"
    >
      {img}
    </span>
  );
}

export const WelHireTestLabsLogo = SignalBenchLogo;
export const WelHireTestSuiteLogo = SignalBenchLogo;
