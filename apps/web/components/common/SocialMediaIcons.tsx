import React from 'react';

export type SocialPlatformType =
  | 'INSTAGRAM'
  | 'TIKTOK'
  | 'WHATSAPP'
  | 'FACEBOOK'
  | 'WEBSITE'
  | 'YOUTUBE'
  | 'TWITTER'
  | 'OTHER'
  | string;

export function SocialMediaIcon({
  platform,
  size = 16,
  className = '',
}: {
  platform: SocialPlatformType;
  size?: number;
  className?: string;
}) {
  const normPlatform = (platform || '').toUpperCase().trim();

  switch (normPlatform) {
    case 'INSTAGRAM':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={className}
          style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}
        >
          <defs>
            <radialGradient id="igGrad" cx="30%" cy="107%" r="150%">
              <stop offset="0%" stopColor="#fdf497" />
              <stop offset="5%" stopColor="#fdf497" />
              <stop offset="45%" stopColor="#fd5949" />
              <stop offset="60%" stopColor="#d6249f" />
              <stop offset="90%" stopColor="#285AEB" />
            </radialGradient>
          </defs>
          <rect x="2" y="2" width="20" height="20" rx="6" fill="url(#igGrad)" />
          <rect x="2" y="2" width="20" height="20" rx="6" stroke="#ffffff" strokeWidth="0.5" fill="none" />
          <circle cx="12" cy="12" r="4.5" stroke="#ffffff" strokeWidth="1.8" fill="none" />
          <circle cx="17.2" cy="6.8" r="1.2" fill="#ffffff" />
        </svg>
      );

    case 'TIKTOK':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={className}
          style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}
        >
          <rect x="2" y="2" width="20" height="20" rx="5" fill="#000000" />
          <path
            d="M16.6 8.2c-1.1-.7-1.8-1.9-1.9-3.2h-2.5v11.2c0 1.5-1.2 2.7-2.7 2.7s-2.7-1.2-2.7-2.7c0-1.5 1.2-2.7 2.7-2.7.3 0 .6.1.9.2V11c-.3 0-.6-.1-.9-.1-2.9 0-5.2 2.3-5.2 5.2s2.3 5.2 5.2 5.2c2.9 0 5.2-2.3 5.2-5.2V10.6c1.3.9 2.8 1.4 4.4 1.4V9.5c-1-.1-1.9-.6-2.6-1.3z"
            fill="#25F4EE"
          />
          <path
            d="M16.1 7.7c-1.1-.7-1.8-1.9-1.9-3.2h-2.5v11.2c0 1.5-1.2 2.7-2.7 2.7s-2.7-1.2-2.7-2.7c0-1.5 1.2-2.7 2.7-2.7.3 0 .6.1.9.2V10.5c-.3 0-.6-.1-.9-.1-2.9 0-5.2 2.3-5.2 5.2s2.3 5.2 5.2 5.2c2.9 0 5.2-2.3 5.2-5.2V10.1c1.3.9 2.8 1.4 4.4 1.4V9c-1-.1-1.9-.6-2.6-1.3z"
            fill="#FE2C55"
          />
          <path
            d="M16.3 7.9c-1.1-.7-1.8-1.9-1.9-3.2h-2.5v11.2c0 1.5-1.2 2.7-2.7 2.7s-2.7-1.2-2.7-2.7c0-1.5 1.2-2.7 2.7-2.7.3 0 .6.1.9.2V10.7c-.3 0-.6-.1-.9-.1-2.9 0-5.2 2.3-5.2 5.2s2.3 5.2 5.2 5.2c2.9 0 5.2-2.3 5.2-5.2V10.3c1.3.9 2.8 1.4 4.4 1.4V9.2c-1-.1-1.9-.6-2.6-1.3z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'WHATSAPP':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={className}
          style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}
        >
          <circle cx="12" cy="12" r="10" fill="#25D366" />
          <path
            d="M17.5 14.3c-.3-.1-1.7-.8-1.9-.9-.3-.1-.5-.1-.7.1-.2.3-.8.9-.9 1.1-.2.2-.3.2-.6.1-.3-.1-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.6-2.1-.2-.3 0-.5.1-.6.1-.1.3-.3.4-.5.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5s-.7-1.7-1-2.3c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4s-1.2 1.1-1.2 2.8c0 1.6 1.2 3.2 1.4 3.4.2.2 2.4 3.6 5.8 5.1.8.4 1.4.6 1.9.8.8.3 1.6.2 2.2.1.7-.1 2.1-.8 2.4-1.7.3-.8.3-1.6.2-1.7-.1-.2-.3-.3-.6-.4z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'FACEBOOK':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={className}
          style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}
        >
          <circle cx="12" cy="12" r="10" fill="#1877F2" />
          <path
            d="M13.8 21.8v-7.6h2.6l.4-3h-3V9.3c0-.9.2-1.5 1.5-1.5h1.6V5.1c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H8v3h2.6v7.6h3.2z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'YOUTUBE':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={className}
          style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}
        >
          <rect x="2" y="4" width="20" height="16" rx="5" fill="#FF0000" />
          <polygon points="10,8.5 16,12 10,15.5" fill="#FFFFFF" />
        </svg>
      );

    case 'TWITTER':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={className}
          style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}
        >
          <rect x="2" y="2" width="20" height="20" rx="5" fill="#000000" />
          <path
            d="M17.5 5.5h2.1l-4.6 5.3 5.4 7.2h-4.2l-3.3-4.3-3.8 4.3H7l4.9-5.6L6.7 5.5h4.3l3 4 3.5-4zm-.7 11.2h1.2L9.3 6.7H8l8.8 10z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'WEBSITE':
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={className}
          style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}
        >
          <circle cx="12" cy="12" r="9" stroke="#0284C7" strokeWidth="1.8" fill="rgba(2, 132, 199, 0.15)" />
          <ellipse cx="12" cy="12" rx="4.5" ry="9" stroke="#0284C7" strokeWidth="1.5" />
          <line x1="3" y1="12" x2="21" y2="12" stroke="#0284C7" strokeWidth="1.5" />
        </svg>
      );

    default:
      return (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}
        >
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
      );
  }
}
