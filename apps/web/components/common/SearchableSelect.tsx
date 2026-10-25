'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useI18n } from '@/lib/i18n';

export interface SearchableOption {
  value: string;
  label: string;
  subLabel?: string;
  badge?: string;
  badgeColor?: string;
  disabled?: boolean;
}

interface SearchableSelectProps {
  options: SearchableOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  style?: React.CSSProperties;
  dropdownStyle?: React.CSSProperties;
}

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder,
  searchPlaceholder,
  disabled = false,
  required = false,
  className = '',
  style,
  dropdownStyle,
}: SearchableSelectProps) {
  const { locale } = useI18n();
  const resolvedPlaceholder = placeholder || (locale === 'id' ? '-- Pilih --' : '-- Select --');
  const resolvedSearchPlaceholder = searchPlaceholder || (locale === 'id' ? 'Ketik untuk mencari...' : 'Type to search...');
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedOption = options.find((opt) => opt.value === value);

  const filteredOptions = options.filter((opt) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      opt.label.toLowerCase().includes(q) ||
      (opt.subLabel && opt.subLabel.toLowerCase().includes(q)) ||
      (opt.badge && opt.badge.toLowerCase().includes(q))
    );
  });

  // Close dropdown when clicked outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      // Auto focus search input when opened
      setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const handleSelect = (val: string) => {
    onChange(val);
    setIsOpen(false);
    setSearch('');
  };

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        width: '100%',
        minWidth: 0,
        boxSizing: 'border-box',
        ...style,
      }}
      className={`searchable-select-container ${className}`}
    >
      {/* Trigger Button */}
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        onClick={() => {
          if (!disabled) {
            setIsOpen((prev) => !prev);
            setSearch('');
          }
        }}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
            e.preventDefault();
            setIsOpen((prev) => !prev);
          }
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 12px',
          backgroundColor: disabled ? 'var(--bg-subtle)' : 'var(--bg-surface)',
          border: `1px solid ${isOpen ? 'var(--brand-ocean)' : 'var(--border-strong)'}`,
          borderRadius: 'var(--radius-md, 6px)',
          cursor: disabled ? 'not-allowed' : 'pointer',
          minHeight: '38px',
          boxShadow: isOpen ? '0 0 0 3px rgba(37, 141, 203, 0.15)' : 'none',
          transition: 'all 0.15s ease',
          userSelect: 'none',
          width: '100%',
          minWidth: 0,
          boxSizing: 'border-box',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden', flex: '1 1 auto', minWidth: 0 }}>
          {selectedOption ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden', minWidth: 0, flex: '1 1 auto' }}>
              <span
                style={{
                  fontWeight: 600,
                  fontSize: '13px',
                  color: 'var(--text-main)',
                  whiteSpace: 'nowrap',
                  textOverflow: 'ellipsis',
                  overflow: 'hidden',
                  minWidth: 0,
                  flexShrink: 1,
                }}
              >
                {selectedOption.label}
              </span>
              {selectedOption.subLabel && (
                <span
                  style={{
                    fontSize: '11px',
                    color: 'var(--text-muted)',
                    fontFamily: 'var(--font-mono)',
                    whiteSpace: 'nowrap',
                    textOverflow: 'ellipsis',
                    overflow: 'hidden',
                    flexShrink: 0,
                    maxWidth: '120px',
                  }}
                >
                  ({selectedOption.subLabel})
                </span>
              )}
              {selectedOption.badge && (
                <span
                  className="badge badge-neutral"
                  style={{
                    fontSize: '10px',
                    padding: '1px 6px',
                    backgroundColor: selectedOption.badgeColor || undefined,
                    flexShrink: 0,
                  }}
                >
                  {selectedOption.badge}
                </span>
              )}
            </div>
          ) : (
            <span style={{ color: 'var(--text-muted)', fontSize: '13px', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
              {resolvedPlaceholder} {required && '*'}
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginLeft: '6px', color: 'var(--text-muted)', flexShrink: 0 }}>
          {value && !disabled && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              style={{
                cursor: 'pointer',
                fontSize: '12px',
                padding: '0 4px',
                borderRadius: '4px',
                color: 'var(--text-subtle)',
              }}
              title={locale === 'id' ? 'Hapus Pilihan' : 'Clear selection'}
            >
              ✕
            </span>
          )}
          <span style={{ fontSize: '10px', transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
            ▼
          </span>
        </div>
      </div>

      {/* Dropdown Menu */}
      {isOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            minWidth: 'max(100%, 320px)',
            maxWidth: '480px',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--radius-md, 8px)',
            boxShadow: '0 12px 32px rgba(0, 0, 0, 0.28)',
            zIndex: 9999,
            maxHeight: '280px',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            animation: 'fadeIn 0.15s ease-out',
            ...dropdownStyle,
          }}
        >
          {/* Search Input Box */}
          <div
            style={{
              padding: '8px',
              borderBottom: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-subtle)',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>🔍</span>
            <input
              ref={inputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={resolvedSearchPlaceholder.replace(/^🔍\s*/, '')}
              style={{
                width: '100%',
                padding: '5px 8px',
                fontSize: '12px',
                border: '1px solid var(--border-strong)',
                borderRadius: '4px',
                outline: 'none',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-main)',
              }}
              onClick={(e) => e.stopPropagation()}
            />
            {search && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSearch('');
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  fontSize: '11px',
                  padding: '2px 4px',
                }}
              >
                ✕
              </button>
            )}
          </div>

          {/* Options List */}
          <div style={{ overflowY: 'auto', flex: 1, padding: '4px' }}>
            {filteredOptions.length === 0 ? (
              <div style={{ padding: '12px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
                {locale === 'id' ? 'Tidak ada data yang cocok' : 'No matching results found'} &quot;{search}&quot;
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <div
                    key={opt.value}
                    role="button"
                    tabIndex={opt.disabled ? -1 : 0}
                    onClick={() => {
                      if (!opt.disabled) handleSelect(opt.value);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 10px',
                      borderRadius: '4px',
                      fontSize: '12px',
                      cursor: opt.disabled ? 'not-allowed' : 'pointer',
                      opacity: opt.disabled ? 0.6 : 1,
                      backgroundColor: opt.disabled
                        ? 'rgba(239, 68, 68, 0.05)'
                        : isSelected
                        ? 'rgba(37, 141, 203, 0.12)'
                        : 'transparent',
                      color: isSelected ? 'var(--brand-ocean)' : opt.disabled ? 'var(--text-subtle)' : 'var(--text-main)',
                      fontWeight: isSelected ? 700 : 400,
                      transition: 'background-color 0.1s',
                    }}
                    onMouseEnter={(e) => {
                      if (!isSelected && !opt.disabled) {
                        e.currentTarget.style.backgroundColor = 'var(--bg-subtle)';
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!isSelected && !opt.disabled) {
                        e.currentTarget.style.backgroundColor = 'transparent';
                      }
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden', minWidth: 0, flex: '1 1 auto' }}>
                      <span style={{ textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap', minWidth: 0, flexShrink: 1, textDecoration: opt.disabled ? 'line-through' : 'none' }}>
                        {opt.label}
                      </span>
                      {opt.subLabel && (
                        <span
                          style={{
                            fontSize: '11px',
                            color: 'var(--text-muted)',
                            fontFamily: 'var(--font-mono)',
                            whiteSpace: 'nowrap',
                            textOverflow: 'ellipsis',
                            overflow: 'hidden',
                            flexShrink: 0,
                            maxWidth: '120px',
                          }}
                        >
                          ({opt.subLabel})
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                      {opt.badge && (
                        <span
                          className="badge"
                          style={{
                            fontSize: '10px',
                            padding: '1px 6px',
                            backgroundColor: opt.badgeColor || 'var(--bg-subtle)',
                            color: opt.badgeColor ? '#fff' : 'inherit',
                            fontWeight: 700,
                            borderRadius: '4px',
                          }}
                        >
                          {opt.badge}
                        </span>
                      )}
                      {isSelected && <span style={{ color: 'var(--brand-ocean)', fontSize: '12px' }}>✓</span>}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface SearchableMultiSelectProps {
  options: SearchableOption[];
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
  dropdownStyle?: React.CSSProperties;
}

export function SearchableMultiSelect({
  options,
  values,
  onChange,
  placeholder,
  searchPlaceholder,
  disabled = false,
  className = '',
  style,
  dropdownStyle,
}: SearchableMultiSelectProps) {
  const { locale } = useI18n();
  const resolvedPlaceholder = placeholder || (locale === 'id' ? '-- Pilih --' : '-- Select --');
  const resolvedSearchPlaceholder = searchPlaceholder || (locale === 'id' ? 'Ketik untuk mencari...' : 'Type to search...');
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedOptions = options.filter((opt) => values.includes(opt.value));

  const filteredOptions = options.filter((opt) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      opt.label.toLowerCase().includes(q) ||
      (opt.subLabel && opt.subLabel.toLowerCase().includes(q)) ||
      (opt.badge && opt.badge.toLowerCase().includes(q))
    );
  });

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const handleToggle = (val: string) => {
    if (values.includes(val)) {
      onChange(values.filter((v) => v !== val));
    } else {
      onChange([...values, val]);
    }
  };

  const handleRemove = (val: string, e: React.MouseEvent) => {
    e.stopPropagation();
    onChange(values.filter((v) => v !== val));
  };

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        width: '100%',
        minWidth: 0,
        boxSizing: 'border-box',
        ...style,
      }}
      className={`searchable-multiselect-container ${className}`}
    >
      {/* Trigger Box */}
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        onClick={() => {
          if (!disabled) {
            setIsOpen((prev) => !prev);
            setSearch('');
          }
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '4px 8px',
          backgroundColor: disabled ? 'var(--bg-subtle)' : 'var(--bg-surface)',
          border: `1px solid ${isOpen ? 'var(--brand-ocean)' : 'var(--border-strong)'}`,
          borderRadius: 'var(--radius-md, 6px)',
          cursor: disabled ? 'not-allowed' : 'pointer',
          minHeight: '34px',
          boxShadow: isOpen ? '0 0 0 3px rgba(37, 141, 203, 0.15)' : 'none',
          transition: 'all 0.15s ease',
          userSelect: 'none',
          flexWrap: 'wrap',
          gap: '4px',
          width: '100%',
          minWidth: 0,
          boxSizing: 'border-box',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center', flex: '1 1 auto', minWidth: 0 }}>
          {selectedOptions.length === 0 ? (
            <span style={{ color: 'var(--text-muted)', fontSize: '12px', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>{resolvedPlaceholder}</span>
          ) : (
            selectedOptions.map((opt) => (
              <span
                key={opt.value}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  backgroundColor: 'rgba(37, 141, 203, 0.12)',
                  color: 'var(--brand-ocean)',
                  border: '1px solid rgba(37, 141, 203, 0.25)',
                  borderRadius: '4px',
                  padding: '1px 6px',
                  fontSize: '11px',
                  fontWeight: 600,
                  maxWidth: '100%',
                  minWidth: 0,
                  overflow: 'hidden',
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
                  {opt.label}
                </span>
                {!disabled && (
                  <span
                    role="button"
                    tabIndex={0}
                    onClick={(e) => handleRemove(opt.value, e)}
                    style={{
                      cursor: 'pointer',
                      fontSize: '10px',
                      lineHeight: 1,
                      marginLeft: '2px',
                      flexShrink: 0,
                    }}
                    title={locale === 'id' ? `Hapus ${opt.label}` : `Remove ${opt.label}`}
                  >
                    ✕
                  </span>
                )}
              </span>
            ))
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginLeft: 'auto', color: 'var(--text-muted)', flexShrink: 0 }}>
          {values.length > 0 && !disabled && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onChange([]);
              }}
              style={{
                cursor: 'pointer',
                fontSize: '11px',
                padding: '0 3px',
                color: 'var(--text-subtle)',
              }}
              title={locale === 'id' ? 'Hapus Semua Pilihan' : 'Clear all selections'}
            >
              ✕
            </span>
          )}
          <span style={{ fontSize: '9px', transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s' }}>
            ▼
          </span>
        </div>
      </div>

      {/* Multi Dropdown Menu */}
      {isOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            minWidth: 'max(100%, 280px)',
            maxWidth: '420px',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
            borderRadius: 'var(--radius-md, 8px)',
            boxShadow: '0 12px 32px rgba(0, 0, 0, 0.28)',
            zIndex: 9999,
            maxHeight: '260px',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            ...dropdownStyle,
          }}
        >
          {/* Search Input Box */}
          <div
            style={{
              padding: '8px',
              borderBottom: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-subtle)',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>🔍</span>
            <input
              ref={inputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={resolvedSearchPlaceholder.replace(/^🔍\s*/, '')}
              style={{
                width: '100%',
                padding: '5px 8px',
                fontSize: '12px',
                border: '1px solid var(--border-strong)',
                borderRadius: '4px',
                outline: 'none',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-main)',
              }}
              onClick={(e) => e.stopPropagation()}
            />
          </div>

          {/* Options Checklist */}
          <div style={{ overflowY: 'auto', flex: 1, padding: '4px' }}>
            {filteredOptions.length === 0 ? (
              <div style={{ padding: '10px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
                {locale === 'id' ? 'Tidak ada opsi yang cocok' : 'No matching options found'} &quot;{search}&quot;
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = values.includes(opt.value);
                return (
                  <div
                    key={opt.value}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleToggle(opt.value)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '6px 8px',
                      borderRadius: '4px',
                      fontSize: '12px',
                      cursor: 'pointer',
                      backgroundColor: isSelected ? 'rgba(37, 141, 203, 0.1)' : 'transparent',
                      color: isSelected ? 'var(--brand-ocean)' : 'var(--text-main)',
                      fontWeight: isSelected ? 600 : 400,
                      transition: 'background-color 0.1s',
                    }}
                    onMouseEnter={(e) => {
                      if (!isSelected) e.currentTarget.style.backgroundColor = 'var(--bg-subtle)';
                    }}
                    onMouseLeave={(e) => {
                      if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {}} // Controlled by row click
                        style={{ cursor: 'pointer' }}
                      />
                      <span>{opt.label}</span>
                      {opt.subLabel && (
                        <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          ({opt.subLabel})
                        </span>
                      )}
                    </div>
                    {opt.badge && (
                      <span className="badge badge-neutral" style={{ fontSize: '10px', padding: '1px 5px' }}>
                        {opt.badge}
                      </span>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

