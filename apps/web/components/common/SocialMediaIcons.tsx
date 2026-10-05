import React from 'react';

export type SocialPlatformType =
  | 'INSTAGRAM'
  | 'TIKTOK'
  | 'WHATSAPP'
  | 'SHOPEE'
  | 'TOKOPEDIA'
  | 'TIKTOKSHOP'
  | 'LAZADA'
  | 'BLIBLI'
  | 'GOFOOD'
  | 'GRABFOOD'
  | 'SHOPEEFOOD'
  | 'FACEBOOK'
  | 'WEBSITE'
  | 'YOUTUBE'
  | 'TWITTER'
  | 'EMAIL'
  | 'PHONE'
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
    case 'SHOPEE':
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
          <rect x="2" y="2" width="20" height="20" rx="5" fill="#EE4D2D" />
          <path
            d="M8.5 8C8.5 6.07 10.07 4.5 12 4.5C13.93 4.5 15.5 6.07 15.5 8V9H17.5C17.78 9 18 9.22 18 9.5L17.2 18.5C17.17 18.78 16.94 19 16.66 19H7.34C7.06 19 6.83 18.78 6.8 18.5L6 9.5C6 9.22 6.22 9 6.5 9H8.5V8ZM10 8V9H14V8C14 6.9 13.1 6 12 6C10.9 6 10 6.9 10 8ZM12 11.2C10.8 11.2 9.8 11.7 9.8 12.6C9.8 14.1 14.2 13.6 14.2 15.4C14.2 16.5 13.2 17.2 12 17.2C10.7 17.2 9.7 16.4 9.7 15.5H8.7C8.7 17 10.1 18.1 12 18.1C13.8 18.1 15.2 17 15.2 15.4C15.2 13.7 10.8 14.3 10.8 12.6C10.8 12.1 11.3 11.7 12 11.7C12.9 11.7 13.7 12.2 13.8 13H14.8C14.7 11.9 13.5 11.2 12 11.2Z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'TOKOPEDIA':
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
          <rect x="2" y="2" width="20" height="20" rx="5" fill="#03AC0E" />
          <path
            d="M12 4.5C9.5 4.5 7.5 6.5 7.5 9V10H6C5.45 10 5 10.45 5 11L6.2 18.5C6.3 19.3 7 20 7.8 20H16.2C17 20 17.7 19.3 17.8 18.5L19 11C19 10.45 18.55 10 18 10H16.5V9C16.5 6.5 14.5 4.5 12 4.5ZM9 9C9 7.34 10.34 6 12 6C13.66 6 15 7.34 15 9V10H9V9ZM9.5 13C10.33 13 11 13.67 11 14.5C11 15.33 10.33 16 9.5 16C8.67 16 8 15.33 8 14.5C8 13.67 8.67 13 9.5 13ZM14.5 13C15.33 13 16 13.67 16 14.5C16 15.33 15.33 16 14.5 16C13.67 16 13 15.33 13 14.5C13 13.67 13.67 13 14.5 13Z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'TIKTOKSHOP':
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
            d="M16 6.5C15 5.8 14.3 4.8 14.2 3.5H12V13.8C12 15.3 10.8 16.5 9.3 16.5C7.8 16.5 6.6 15.3 6.6 13.8C6.6 12.3 7.8 11.1 9.3 11.1C9.6 11.1 9.9 11.2 10.2 11.3V9.1C9.9 9.1 9.6 9 9.3 9C6.7 9 4.5 11.2 4.5 13.8C4.5 16.4 6.7 18.6 9.3 18.6C11.9 18.6 14.1 16.4 14.1 13.8V8.6C15.2 9.4 16.5 9.9 18 9.9V7.7C17.3 7.7 16.6 7.3 16 6.5Z"
            fill="#25F4EE"
          />
          <path
            d="M15.5 6C14.5 5.3 13.8 4.3 13.7 3H11.5V13.3C11.5 14.8 10.3 16 8.8 16C7.3 16 6.1 14.8 6.1 13.3C6.1 11.8 7.3 10.6 8.8 10.6C9.1 10.6 9.4 10.7 9.7 10.8V8.6C9.4 8.6 9.1 8.5 8.8 8.5C6.2 8.5 4 10.7 4 13.3C4 15.9 6.2 18.1 8.8 18.1C11.4 18.1 13.6 15.9 13.6 13.3V8.1C14.7 8.9 16 9.4 17.5 9.4V7.2C16.8 7.2 16.1 6.8 15.5 6Z"
            fill="#FE2C55"
          />
          <path
            d="M15.7 6.2C14.7 5.5 14 4.5 13.9 3.2H11.7V13.5C11.7 15 10.5 16.2 9 16.2C7.5 16.2 6.3 15 6.3 13.5C6.3 12 7.5 10.8 9 10.8C9.3 10.8 9.6 10.9 9.9 11V8.8C9.6 8.8 9.3 8.7 9 8.7C6.4 8.7 4.2 10.9 4.2 13.5C4.2 16.1 6.4 18.3 9 18.3C11.6 18.3 13.8 16.1 13.8 13.5V8.3C14.9 9.1 16.2 9.6 17.7 9.6V7.4C17 7.4 16.3 7 15.7 6.2Z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'LAZADA':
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
          <rect x="2" y="2" width="20" height="20" rx="5" fill="#0F146D" />
          <path
            d="M12 5.5L7 9.5V17.5C7 18.05 7.45 18.5 8 18.5H16C16.55 18.5 17 18.05 17 17.5V9.5L12 5.5ZM12 8L15 10.5V16.5H9V10.5L12 8ZM12 11C11.17 11 10.5 11.67 10.5 12.5C10.5 13.33 11.17 14 12 14C12.83 14 13.5 13.33 13.5 12.5C13.5 11.67 12.83 11 12 11Z"
            fill="#F32A59"
          />
          <path
            d="M12 9L14 11V15H10V11L12 9Z"
            fill="#FF8000"
          />
        </svg>
      );

    case 'BLIBLI':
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
          <rect x="2" y="2" width="20" height="20" rx="5" fill="#0095DA" />
          <path
            d="M16.5 8.5H14.5V7C14.5 5.62 13.38 4.5 12 4.5C10.62 4.5 9.5 5.62 9.5 7V8.5H7.5C6.67 8.5 6 9.17 6 10L7.2 18.5C7.3 19.3 8 20 8.8 20H15.2C16 20 16.7 19.3 16.8 18.5L18 10C18 9.17 17.33 8.5 16.5 8.5ZM11 7C11 6.45 11.45 6 12 6C12.55 6 13 6.45 13 7V8.5H11V7ZM12 12C13.1 12 14 12.9 14 14C14 15.1 13.1 16 12 16C10.9 16 10 15.1 10 14C10 12.9 10.9 12 12 12Z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'GOFOOD':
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
          <rect x="2" y="2" width="20" height="20" rx="5" fill="#ED2736" />
          <path
            d="M12 5C7.58 5 4 8.58 4 13C4 16.42 6.13 19.34 9.16 20.48C9.69 20.67 10 20.3 10 19.82V18.1C7.78 18.58 7.31 17.03 7.31 17.03C6.95 16.11 6.43 15.87 6.43 15.87C5.7 15.38 6.48 15.39 6.48 15.39C7.29 15.45 7.71 16.22 7.71 16.22C8.42 17.44 9.58 17.09 10.04 16.88C10.11 16.36 10.32 16.01 10.55 15.81C8.78 15.61 6.91 14.93 6.91 11.89C6.91 11.02 7.22 10.32 7.73 9.77C7.65 9.57 7.37 8.76 7.81 7.66C7.81 7.66 8.48 7.45 10 8.48C10.64 8.3 11.32 8.21 12 8.21C12.68 8.21 13.36 8.3 14 8.48C15.52 7.45 16.19 7.66 16.19 7.66C16.63 8.76 16.35 9.57 16.27 9.77C16.78 10.32 17.09 11.02 17.09 11.89C17.09 14.94 15.22 15.61 13.44 15.81C13.73 16.06 13.99 16.55 13.99 17.31V19.82C13.99 20.3 14.3 20.68 14.84 20.48C17.87 19.34 20 16.42 20 13C20 8.58 16.42 5 12 5Z"
            fill="#FFFFFF"
          />
          <circle cx="12" cy="13" r="3.5" fill="#FFFFFF" />
          <circle cx="12" cy="13" r="2" fill="#ED2736" />
        </svg>
      );

    case 'GRABFOOD':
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
          <rect x="2" y="2" width="20" height="20" rx="5" fill="#00B14F" />
          <path
            d="M12 6C8.69 6 6 8.69 6 12C6 15.31 8.69 18 12 18C15.31 18 18 15.31 18 12C18 8.69 15.31 6 12 6ZM12 16.2C9.68 16.2 7.8 14.32 7.8 12C7.8 9.68 9.68 7.8 12 7.8C14.32 7.8 16.2 9.68 16.2 12C16.2 14.32 14.32 16.2 12 16.2Z"
            fill="#FFFFFF"
          />
          <path
            d="M12 9.5C10.62 9.5 9.5 10.62 9.5 12C9.5 13.38 10.62 14.5 12 14.5C13.38 14.5 14.5 13.38 14.5 12C14.5 10.62 13.38 9.5 12 9.5Z"
            fill="#FFFFFF"
          />
        </svg>
      );

    case 'SHOPEEFOOD':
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
          <rect x="2" y="2" width="20" height="20" rx="5" fill="#EE4D2D" />
          <path
            d="M12 5C8.13 5 5 8.13 5 12C5 15.87 8.13 19 12 19C15.87 19 19 15.87 19 12C19 8.13 15.87 5 12 5ZM12 7C14.76 7 17 9.24 17 12C17 14.76 14.76 17 12 17C9.24 17 7 14.76 7 12C7 9.24 9.24 7 12 7ZM10.5 9.5V14.5L14.5 12L10.5 9.5Z"
            fill="#FFFFFF"
          />
        </svg>
      );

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

    case 'EMAIL':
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
          <rect x="2" y="4" width="20" height="16" rx="4" fill="#0284C7" />
          <path d="M4 6L12 12L20 6" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'PHONE':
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
          <circle cx="12" cy="12" r="10" fill="#10B981" />
          <path
            d="M16 14.5C15.2 14.5 14.4 14.1 13.8 13.5C13.2 12.9 12.8 12.1 12.8 11.3C12.8 10.9 13 10.6 13.2 10.3L13.7 9.8C13.9 9.6 13.9 9.3 13.7 9.1L12.4 7.3C12.2 7.1 11.9 7.1 11.7 7.3L10.8 8.2C10.3 8.7 10 9.4 10 10.1C10 12.3 11.7 14 13.9 14C14.6 14 15.3 13.7 15.8 13.2L16.7 12.3C16.9 12.1 16.9 11.8 16.7 11.6L14.9 10.3C14.7 10.1 14.4 10.1 14.2 10.3L13.7 10.8C13.6 10.9 13.4 11 13.2 11C12.8 11 12.4 10.6 12.4 10.2C12.4 10 12.5 9.8 12.6 9.7L13.1 9.2"
            fill="#FFFFFF"
          />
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

export interface PlatformMeta {
  label: string;
  category: 'MARKETPLACE' | 'FOOD_DELIVERY' | 'SOCIAL_MEDIA' | 'CONTACT' | 'OTHER';
  categoryLabel: string;
  bgColor: string;
  borderColor: string;
  textColor: string;
  accentColor: string;
}

export function getPlatformMeta(platform: string, theme: 'light' | 'dark' = 'dark'): PlatformMeta {
  const norm = (platform || '').toUpperCase().trim();
  const isLight = theme === 'light';

  switch (norm) {
    case 'SHOPEE':
      return {
        label: 'Shopee',
        category: 'MARKETPLACE',
        categoryLabel: 'Shopee Store',
        bgColor: isLight ? '#FFF7ED' : 'rgba(238, 77, 45, 0.12)',
        borderColor: isLight ? '#FDBA74' : 'rgba(238, 77, 45, 0.45)',
        textColor: isLight ? '#EA580C' : '#FF7A59',
        accentColor: '#EE4D2D',
      };
    case 'TOKOPEDIA':
      return {
        label: 'Tokopedia',
        category: 'MARKETPLACE',
        categoryLabel: 'Tokopedia Store',
        bgColor: isLight ? '#F0FDF4' : 'rgba(3, 172, 14, 0.12)',
        borderColor: isLight ? '#86EFAC' : 'rgba(3, 172, 14, 0.45)',
        textColor: isLight ? '#16A34A' : '#4ADE80',
        accentColor: '#03AC0E',
      };
    case 'TIKTOKSHOP':
      return {
        label: 'TikTok Shop',
        category: 'MARKETPLACE',
        categoryLabel: 'TikTok Shop',
        bgColor: isLight ? '#FFF1F2' : 'rgba(254, 44, 85, 0.12)',
        borderColor: isLight ? '#FDA4AF' : 'rgba(254, 44, 85, 0.45)',
        textColor: isLight ? '#E11D48' : '#FE2C55',
        accentColor: '#FE2C55',
      };
    case 'LAZADA':
      return {
        label: 'Lazada',
        category: 'MARKETPLACE',
        categoryLabel: 'Lazada Store',
        bgColor: isLight ? '#FFF1F2' : 'rgba(15, 20, 109, 0.25)',
        borderColor: isLight ? '#FDA4AF' : 'rgba(243, 42, 89, 0.45)',
        textColor: isLight ? '#BE123C' : '#F32A59',
        accentColor: '#F32A59',
      };
    case 'BLIBLI':
      return {
        label: 'Blibli',
        category: 'MARKETPLACE',
        categoryLabel: 'Blibli Store',
        bgColor: isLight ? '#F0F9FF' : 'rgba(0, 149, 218, 0.12)',
        borderColor: isLight ? '#7DD3FC' : 'rgba(0, 149, 218, 0.45)',
        textColor: isLight ? '#0284C7' : '#38BDF8',
        accentColor: '#0095DA',
      };
    case 'GOFOOD':
      return {
        label: 'GoFood',
        category: 'FOOD_DELIVERY',
        categoryLabel: 'Pesan GoFood',
        bgColor: isLight ? '#FEF2F2' : 'rgba(237, 39, 54, 0.12)',
        borderColor: isLight ? '#FCA5A5' : 'rgba(237, 39, 54, 0.45)',
        textColor: isLight ? '#DC2626' : '#F87171',
        accentColor: '#ED2736',
      };
    case 'GRABFOOD':
      return {
        label: 'GrabFood',
        category: 'FOOD_DELIVERY',
        categoryLabel: 'Pesan GrabFood',
        bgColor: isLight ? '#F0FDF4' : 'rgba(0, 177, 79, 0.12)',
        borderColor: isLight ? '#86EFAC' : 'rgba(0, 177, 79, 0.45)',
        textColor: isLight ? '#16A34A' : '#4ADE80',
        accentColor: '#00B14F',
      };
    case 'SHOPEEFOOD':
      return {
        label: 'ShopeeFood',
        category: 'FOOD_DELIVERY',
        categoryLabel: 'Pesan ShopeeFood',
        bgColor: isLight ? '#FFF7ED' : 'rgba(238, 77, 45, 0.12)',
        borderColor: isLight ? '#FDBA74' : 'rgba(238, 77, 45, 0.45)',
        textColor: isLight ? '#EA580C' : '#FB923C',
        accentColor: '#EE4D2D',
      };
    case 'INSTAGRAM':
      return {
        label: 'Instagram',
        category: 'SOCIAL_MEDIA',
        categoryLabel: 'Instagram',
        bgColor: isLight ? '#FDF2F8' : 'rgba(214, 36, 159, 0.12)',
        borderColor: isLight ? '#F472B6' : 'rgba(214, 36, 159, 0.45)',
        textColor: isLight ? '#DB2777' : '#F472B6',
        accentColor: '#D6249F',
      };
    case 'WHATSAPP':
      return {
        label: 'WhatsApp',
        category: 'CONTACT',
        categoryLabel: 'Chat WhatsApp',
        bgColor: isLight ? '#F0FDF4' : 'rgba(37, 211, 102, 0.12)',
        borderColor: isLight ? '#86EFAC' : 'rgba(37, 211, 102, 0.45)',
        textColor: isLight ? '#15803D' : '#4ADE80',
        accentColor: '#25D366',
      };
    case 'TIKTOK':
      return {
        label: 'TikTok',
        category: 'SOCIAL_MEDIA',
        categoryLabel: 'TikTok',
        bgColor: isLight ? '#F8FAFC' : 'rgba(37, 244, 238, 0.10)',
        borderColor: isLight ? '#CBD5E1' : 'rgba(37, 244, 238, 0.4)',
        textColor: isLight ? '#0F172A' : '#67E8F9',
        accentColor: '#25F4EE',
      };
    case 'FACEBOOK':
      return {
        label: 'Facebook',
        category: 'SOCIAL_MEDIA',
        categoryLabel: 'Facebook',
        bgColor: isLight ? '#EFF6FF' : 'rgba(24, 119, 242, 0.12)',
        borderColor: isLight ? '#93C5FD' : 'rgba(24, 119, 242, 0.45)',
        textColor: isLight ? '#1D4ED8' : '#60A5FA',
        accentColor: '#1877F2',
      };
    case 'YOUTUBE':
      return {
        label: 'YouTube',
        category: 'SOCIAL_MEDIA',
        categoryLabel: 'YouTube',
        bgColor: isLight ? '#FEF2F2' : 'rgba(255, 0, 0, 0.12)',
        borderColor: isLight ? '#FCA5A5' : 'rgba(255, 0, 0, 0.45)',
        textColor: isLight ? '#DC2626' : '#F87171',
        accentColor: '#FF0000',
      };
    case 'TWITTER':
      return {
        label: 'X (Twitter)',
        category: 'SOCIAL_MEDIA',
        categoryLabel: 'X (Twitter)',
        bgColor: isLight ? '#F8FAFC' : 'rgba(255, 255, 255, 0.08)',
        borderColor: isLight ? '#CBD5E1' : 'rgba(255, 255, 255, 0.25)',
        textColor: isLight ? '#0F172A' : '#F1F5F9',
        accentColor: '#000000',
      };
    case 'WEBSITE':
      return {
        label: 'Website',
        category: 'CONTACT',
        categoryLabel: 'Website Resmi',
        bgColor: isLight ? '#F0F9FF' : 'rgba(2, 132, 199, 0.12)',
        borderColor: isLight ? '#7DD3FC' : 'rgba(2, 132, 199, 0.45)',
        textColor: isLight ? '#0284C7' : '#38BDF8',
        accentColor: '#0284C7',
      };
    case 'PHONE':
      return {
        label: 'Telepon',
        category: 'CONTACT',
        categoryLabel: 'Call Center',
        bgColor: isLight ? '#F0FDF4' : 'rgba(16, 185, 129, 0.12)',
        borderColor: isLight ? '#86EFAC' : 'rgba(16, 185, 129, 0.45)',
        textColor: isLight ? '#15803D' : '#34D399',
        accentColor: '#10B981',
      };
    case 'EMAIL':
      return {
        label: 'Email',
        category: 'CONTACT',
        categoryLabel: 'Email Kontak',
        bgColor: isLight ? '#F0F9FF' : 'rgba(2, 132, 199, 0.12)',
        borderColor: isLight ? '#7DD3FC' : 'rgba(2, 132, 199, 0.45)',
        textColor: isLight ? '#0284C7' : '#38BDF8',
        accentColor: '#0284C7',
      };
    default:
      return {
        label: 'Link',
        category: 'OTHER',
        categoryLabel: 'Kontak Publik',
        bgColor: isLight ? '#F1F5F9' : 'rgba(255, 255, 255, 0.06)',
        borderColor: isLight ? '#CBD5E1' : 'rgba(255, 255, 255, 0.2)',
        textColor: isLight ? '#334155' : '#E2E8F0',
        accentColor: '#94A3B8',
      };
  }
}

export function SocialChannelBadge({
  platform,
  value,
  theme = 'dark',
  variant = 'compact',
}: {
  platform: string;
  value: string;
  theme?: 'light' | 'dark';
  variant?: 'compact' | 'card';
}) {
  const meta = getPlatformMeta(platform, theme);
  const isLight = theme === 'light';
  const textColor = isLight ? '#0F172A' : '#FFFFFF';

  if (variant === 'card') {
    return (
      <div
        className="social-channel-card"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          padding: '8px 14px',
          background: meta.bgColor,
          border: `1.5px solid ${meta.borderColor}`,
          borderRadius: '12px',
          boxShadow: isLight ? '0 2px 8px rgba(0, 0, 0, 0.04)' : '0 4px 12px rgba(0, 0, 0, 0.18)',
          transition: 'transform 0.15s ease, box-shadow 0.15s ease',
          minWidth: '160px',
        }}
      >
        <SocialMediaIcon platform={platform} size={22} />
        <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <span
            style={{
              fontSize: '10.5px',
              fontWeight: 800,
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
              color: meta.textColor,
              lineHeight: 1.1,
            }}
          >
            {meta.label}
          </span>
          <span
            className="channel-value"
            style={{
              fontSize: '13px',
              fontWeight: 700,
              color: textColor,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              lineHeight: 1.3,
            }}
          >
            {value}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="social-channel-badge"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '3px 10px',
        background: meta.bgColor,
        border: `1px solid ${meta.borderColor}`,
        borderRadius: '9999px',
        fontSize: '12px',
        fontWeight: 600,
        color: textColor,
        whiteSpace: 'nowrap',
        flexShrink: 0,
        boxShadow: isLight ? '0 1px 3px rgba(0,0,0,0.05)' : '0 2px 6px rgba(0,0,0,0.15)',
      }}
    >
      <SocialMediaIcon platform={platform} size={15} />
      <span style={{ fontSize: '11px', color: meta.textColor, fontWeight: 800 }}>{meta.label}:</span>
      <span className="channel-value" style={{ fontWeight: 700, color: textColor }}>{value}</span>
    </div>
  );
}

