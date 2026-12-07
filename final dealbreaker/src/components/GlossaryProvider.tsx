import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { BookOpen, Search, X } from 'lucide-react';
import { FINANCIAL_GLOSSARY, type GlossaryEntry } from '../data/financialGlossary';

interface ActivePopoverState {
  entry: GlossaryEntry;
  anchorRect: {
    top: number;
    bottom: number;
    left: number;
    right: number;
    width: number;
  };
  triggerElement: HTMLElement | null;
}

interface GlossaryContextValue {
  activeId: string | null;
  openEntry: (entry: GlossaryEntry, element: HTMLElement) => void;
  closePopover: () => void;
  isSearchOpen: boolean;
  openSearchModal: () => void;
  closeSearchModal: () => void;
}

const GlossaryContext = createContext<GlossaryContextValue>({
  activeId: null,
  openEntry: () => undefined,
  closePopover: () => undefined,
  isSearchOpen: false,
  openSearchModal: () => undefined,
  closeSearchModal: () => undefined,
});

export function useGlossary() {
  return useContext(GlossaryContext);
}

export function GlossaryProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<ActivePopoverState | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const popoverRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const lastSearchTriggerRef = useRef<HTMLElement | null>(null);

  const closePopover = useCallback(() => {
    setActive((prev) => {
      if (prev?.triggerElement && document.contains(prev.triggerElement)) {
        window.requestAnimationFrame(() => {
          prev.triggerElement?.focus({ preventScroll: true });
        });
      }
      return null;
    });
  }, []);

  const openEntry = useCallback((entry: GlossaryEntry, element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    setActive({
      entry,
      anchorRect: {
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        right: rect.right,
        width: rect.width,
      },
      triggerElement: element,
    });
  }, []);

  const openSearchModal = useCallback(() => {
    lastSearchTriggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setActive(null);
    setIsSearchOpen(true);
  }, []);

  const closeSearchModal = useCallback(() => {
    setIsSearchOpen(false);
    if (lastSearchTriggerRef.current && document.contains(lastSearchTriggerRef.current)) {
      const target = lastSearchTriggerRef.current;
      window.requestAnimationFrame(() => {
        target.focus({ preventScroll: true });
      });
    }
  }, []);

  useEffect(() => {
    if (!isSearchOpen) return;
    const focusTimer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 30);
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeSearchModal();
      }
    };
    window.addEventListener('keydown', handleEsc, true);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleEsc, true);
    };
  }, [isSearchOpen, closeSearchModal]);

  useEffect(() => {
    if (!active) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closePopover();
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (active.triggerElement?.contains(target)) return;
      setActive(null);
    };

    const handleScrollOrResize = () => {
      if (!active.triggerElement || !document.contains(active.triggerElement)) {
        setActive(null);
        return;
      }
      const rect = active.triggerElement.getBoundingClientRect();
      setActive((prev) =>
        prev
          ? {
              ...prev,
              anchorRect: {
                top: rect.top,
                bottom: rect.bottom,
                left: rect.left,
                right: rect.right,
                width: rect.width,
              },
            }
          : null
      );
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [active, closePopover]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = !q
      ? FINANCIAL_GLOSSARY
      : FINANCIAL_GLOSSARY.filter((entry) => {
          const haystack = [
            entry.term,
            entry.fullName ?? '',
            entry.definition,
            entry.formula ?? '',
            ...entry.aliases,
          ]
            .join(' ')
            .toLowerCase();
          return haystack.includes(q);
        });
    return [...list].sort((a, b) => a.term.localeCompare(b.term));
  }, [searchQuery]);

  const computePopoverStyle = (): React.CSSProperties => {
    if (!active) return {};
    const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const viewportH = typeof window !== 'undefined' ? window.innerHeight : 768;
    const maxWidth = Math.min(340, viewportW - 24);
    const estHeight = active.entry.formula ? 205 : 165;

    const centerX = active.anchorRect.left + active.anchorRect.width / 2;
    const left = Math.max(12, Math.min(centerX - maxWidth / 2, viewportW - maxWidth - 12));

    const spaceBelow = viewportH - active.anchorRect.bottom;
    const placeAbove = spaceBelow < estHeight + 16 && active.anchorRect.top > estHeight + 16;

    const top = placeAbove
      ? Math.max(12, active.anchorRect.top - estHeight - 8)
      : Math.min(viewportH - estHeight - 12, active.anchorRect.bottom + 8);

    return {
      position: 'fixed',
      top,
      left,
      width: maxWidth,
      zIndex: 60,
    };
  };

  return (
    <GlossaryContext.Provider
      value={{
        activeId: active?.entry.id ?? null,
        openEntry,
        closePopover,
        isSearchOpen,
        openSearchModal,
        closeSearchModal,
      }}
    >
      {children}

      {/* Inline Term Definition Popover */}
      {active && (
        <div
          ref={popoverRef}
          role="dialog"
          aria-modal="false"
          aria-label={`Financial term definition: ${active.entry.fullName ?? active.entry.term}`}
          style={computePopoverStyle()}
          className="animate-dealbreaker-fade rounded-xl border border-[#CBD5E1] bg-white p-4 shadow-lg text-left"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2 min-w-0">
              <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-[#2563EB]">
                  {active.entry.term}
                </p>
                <h3 className="font-display text-sm font-bold text-[#102A43] leading-snug">
                  {active.entry.fullName ?? active.entry.term}
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={closePopover}
              aria-label="Close definition"
              className="rounded-md p-1 text-[#64748B] hover:bg-[#F5F7FA] hover:text-[#102A43] focus-visible:outline-2 focus-visible:outline-[#2563EB] shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="mt-2.5 text-xs leading-relaxed text-[#172B4D]">
            {active.entry.definition}
          </p>

          {active.entry.formula && (
            <div className="mt-3 rounded-lg border border-[#E2E8F0] bg-[#F5F7FA] px-3 py-2">
              <p className="text-[10px] font-semibold text-[#64748B]">General Formula</p>
              <p className="mt-0.5 font-mono text-[11px] text-[#102A43]">
                {active.entry.formula}
              </p>
            </div>
          )}

          <p className="mt-2.5 text-[10px] text-[#64748B]">
            Neutral educational reference · Press Esc or click outside to close
          </p>
        </div>
      )}

      {/* Searchable Financial Glossary Modal (preserves active case state) */}
      {isSearchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#102A43]/40 p-4 backdrop-blur-[1px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              closeSearchModal();
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Searchable Financial Glossary"
            className="animate-dealbreaker-fade flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#CBD5E1] bg-white shadow-xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-[#F5F7FA] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <BookOpen className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                <div>
                  <h2 className="font-display text-base font-semibold text-[#102A43]">
                    Financial Terminology Glossary
                  </h2>
                  <p className="text-[11px] text-[#64748B]">
                    Search general commercial credit terms and formulas without leaving your case.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeSearchModal}
                aria-label="Close financial glossary"
                className="rounded-lg p-1.5 text-[#64748B] transition-colors hover:bg-[#E2E8F0]/60 hover:text-[#102A43] focus-visible:outline-2 focus-visible:outline-[#2563EB]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Search Bar */}
            <div className="border-b border-[#E2E8F0] px-5 py-3.5">
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#64748B]" aria-hidden="true" />
                <label htmlFor="glossary-search-input" className="sr-only">
                  Search financial terminology
                </label>
                <input
                  ref={searchInputRef}
                  id="glossary-search-input"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search EBITDA, DSCR, working capital, covenants, free cash flow..."
                  className="w-full rounded-lg border border-[#E2E8F0] bg-[#F5F7FA] py-2 pl-9 pr-9 text-sm text-[#172B4D] placeholder:text-[#64748B]/75 focus:border-[#2563EB] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#DBEAFE]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      searchInputRef.current?.focus();
                    }}
                    aria-label="Clear search query"
                    className="absolute right-2.5 rounded p-1 text-[#64748B] hover:text-[#102A43]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <p className="mt-2 text-[11px] text-[#64748B] tabular-nums">
                Showing {filteredEntries.length} of {FINANCIAL_GLOSSARY.length} definitions
              </p>
            </div>

            {/* Results List */}
            <div className="flex-1 overflow-y-auto divide-y divide-[#E2E8F0] px-5 py-2">
              {filteredEntries.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <p className="text-sm font-medium text-[#102A43]">
                    No matching financial terms found.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      searchInputRef.current?.focus();
                    }}
                    className="text-xs font-semibold text-[#2563EB] hover:underline"
                  >
                    Clear search
                  </button>
                </div>
              ) : (
                filteredEntries.map((entry) => (
                  <div key={entry.id} className="py-3.5 space-y-1.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="font-display text-sm font-semibold text-[#102A43]">
                        {entry.term}
                      </h3>
                      {entry.fullName && entry.fullName !== entry.term && (
                        <span className="text-[11px] font-medium text-[#64748B]">
                          {entry.fullName}
                        </span>
                      )}
                    </div>
                    <p className="text-xs leading-relaxed text-[#172B4D]">{entry.definition}</p>
                    {entry.formula && (
                      <div className="rounded-md border border-[#E2E8F0] bg-[#F5F7FA] px-2.5 py-1.5">
                        <span className="text-[10px] font-semibold text-[#64748B] mr-2">
                          Formula:
                        </span>
                        <span className="font-mono text-[11px] text-[#102A43]">
                          {entry.formula}
                        </span>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between border-t border-[#E2E8F0] bg-[#F5F7FA] px-5 py-2.5 text-[11px] text-[#64748B]">
              <span>General educational reference · Case-agnostic definitions</span>
              <span>Press Esc to close</span>
            </div>
          </div>
        </div>
      )}
    </GlossaryContext.Provider>
  );
}

