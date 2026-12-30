import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Check, ChevronDown} from 'lucide-react';

export interface ComboboxOption {
  value: string;
  label: string;
  sublabel?: string;
  keywords?: string;
}

interface SearchableComboboxProps {
  id: string;
  label: string;
  value: string;
  options: ComboboxOption[];
  placeholder?: string;
  onChange: (value: string) => void;
}

export const SearchableCombobox: React.FC<SearchableComboboxProps> = ({
  id,
  label,
  value,
  options,
  placeholder = 'Type to search...',
  onChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value],
  );

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  // Show selected label when closed; live filter query when typing
  const displayValue = isOpen ? query : selectedOption?.label || '';

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return options;
    return options.filter((opt) => {
      const hay = `${opt.label} ${opt.sublabel || ''} ${opt.keywords || ''} ${opt.value}`.toLowerCase();
      return hay.includes(trimmed);
    });
  }, [options, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, isOpen]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setQuery('');
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const commitSelection = (opt: ComboboxOption) => {
    onChange(opt.value);
    setIsOpen(false);
    setQuery('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      setIsOpen(true);
      return;
    }
    if (!isOpen) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => Math.min(filtered.length - 1, prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => Math.max(0, prev - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filtered[activeIndex];
      if (target) commitSelection(target);
    } else if (e.key === 'Escape') {
      setIsOpen(false);
      setQuery('');
    }
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <label
        htmlFor={id}
        className="block text-sm font-medium text-[var(--ink-muted)] mb-1.5"
      >
        {label}
      </label>

      <div className="relative">
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={`${id}-listbox`}
          aria-autocomplete="list"
          autoComplete="off"
          value={displayValue}
          placeholder={selectedOption?.label || placeholder}
          onFocus={() => {
            setIsOpen(true);
            setQuery('');
          }}
          onChange={(e) => {
            if (!isOpen) setIsOpen(true);
            setQuery(e.target.value);
          }}
          onKeyDown={handleKeyDown}
          className="w-full bg-[var(--surface)] border border-[var(--border-strong)] text-[var(--ink)] placeholder:text-[var(--ink-soft)] pl-3.5 pr-10 py-2.5 text-sm font-medium rounded-[var(--radius-input)] focus:outline-none focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 transition-colors"
        />

        <button
          type="button"
          aria-label={`Toggle ${label} dropdown`}
          tabIndex={-1}
          onClick={() => {
            if (isOpen) {
              setIsOpen(false);
              setQuery('');
            } else {
              setIsOpen(true);
              setQuery('');
              inputRef.current?.focus();
            }
          }}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 text-[var(--ink-soft)] hover:text-[var(--ink)] transition-colors cursor-pointer"
        >
          <ChevronDown
            className={`h-4 w-4 transition-transform duration-150 ${isOpen ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      {isOpen && (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          className="absolute z-50 mt-1.5 w-full max-h-56 overflow-y-auto bg-[var(--surface-elevated)] border border-[var(--border-strong)] rounded-[var(--radius-input)] shadow-lg py-1 animate-fade-up"
        >
          {filtered.length === 0 ? (
            <li className="px-3.5 py-2.5 text-sm text-[var(--ink-soft)]">
              No matching options
            </li>
          ) : (
            filtered.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHighlighted = idx === activeIndex;
              return (
                <li
                  key={opt.value}
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    commitSelection(opt);
                  }}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2 text-sm cursor-pointer transition-colors ${
                    isHighlighted
                      ? 'bg-[var(--accent-soft)] text-[var(--ink)]'
                      : 'text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`truncate ${isSelected ? 'font-semibold text-[var(--ink)]' : ''}`}>
                      {opt.label}
                    </span>
                    {opt.sublabel && (
                      <span className="text-xs text-[var(--ink-soft)] truncate">
                        {opt.sublabel}
                      </span>
                    )}
                  </div>
                  {isSelected && <Check className="h-4 w-4 shrink-0 text-[var(--accent)]" />}
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
};
